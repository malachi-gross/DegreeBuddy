"""UNC's Historical Course Record (reports.unc.edu/historical_course_record/) as a CourseSource.

One POST per subject returns every course of that subject with the number of sections that ran in each of the last ten fall and
spring terms. That is exactly "did this course run in term X". The page says its record "does not predict future semesters", and the
wording this product shows says the same.

Traps (ROADMAP section 5): the term comes from each column header and is checked on every cell; a partial read (any subject failing)
raises, because a stored term is treated as the term's complete schedule. Requests are spaced and identify the project."""
from __future__ import annotations
import json
import re
import time
from typing import Callable
from bs4 import BeautifulSoup
from degreebuddy.core.adapter import CourseSource
from degreebuddy.core.model import SectionRow

BASE = "https://reports.unc.edu"
PATH = "/historical_course_record/"
USER_AGENT = "DegreeBuddy-research (course history reader; degreebuddy.com)"
CODE = re.compile(r"\b([A-Z]{2,5})\s?(\d{2,3}[A-Z]{0,2})\b")
NUMBER = re.compile(r"^\d{2,3}[A-Z]{0,2}$")
HEADER = re.compile(r"^(\d{4}) (Fall|Spring)$")


class UNCHistoryError(RuntimeError):
    pass


def parse_subjects(page_html: str) -> list[str]:
    """The subject list the page offers (a JSON array in the page)."""
    soup = BeautifulSoup(page_html, "lxml")
    el = soup.find(id="json_subjects")
    if el is None:
        raise UNCHistoryError("subject list not found on the page: the page layout changed")
    return [str(s) for s in json.loads(el.string or el.get_text())]


def csrf_token(page_html: str) -> str:
    m = re.search(r'name="csrfmiddlewaretoken"\s+value="([^"]+)"', page_html)
    if not m:
        raise UNCHistoryError("form token not found: the page layout changed")
    return m.group(1)


def parse_results(page_html: str, subject: str) -> dict[str, list[SectionRow]]:
    """{term code: sections that ran} for one subject's result page. Raises if the table is missing or a header is not a term."""
    soup = BeautifulSoup(page_html, "lxml")
    table = soup.select_one("#results-table")
    if table is None:
        if re.search(r"Found\s*<strong>\s*0\s*</strong>\s*course", page_html) or "No results found" in page_html:
            return {}                           # the page's own words for a subject with no courses in these terms (EXPR)
        raise UNCHistoryError(f"no results table for {subject}: the page layout changed")
    heads = [th.get_text(strip=True) for th in table.select("thead th")]
    terms = []
    for h in heads[5:]:
        m = HEADER.match(h)
        if not m:
            raise UNCHistoryError(f"unexpected column header {h!r}")
        terms.append(f"{m.group(1)}-{m.group(2).lower()}")
    T = len(terms)
    out: dict[str, list[SectionRow]] = {t: [] for t in terms}
    subj, number = subject, None
    for tr in table.select("tbody tr"):
        tds = tr.find_all("td", recursive=False)
        txt = [re.sub(r"\s+", " ", td.get_text()).strip() for td in tds]
        static = len(txt) - T                  # 5: subject, number, same as, section, title; 4: no subject cell; 3: no number cell either
        if static not in (3, 4, 5):
            raise UNCHistoryError(f"unexpected row shape ({len(txt)} cells) for {subject}")
        cells, counts = txt[:static], txt[static:]
        if static == 5:
            subj = cells.pop(0) or subj
        if static >= 4:
            number = cells.pop(0)
        same_as, section = cells[0], cells[1]
        if number is None or not NUMBER.match(number):
            continue                            # "----" general-elective placeholders and the like
        code = f"{subj} {number}"
        cross = sorted({f"{a} {b}" for a, b in CODE.findall(same_as) if f"{a} {b}" != code})
        for term, n in zip(terms, counts):
            if n.isdigit() and int(n) > 0:
                out[term].append(SectionRow(course_code=code, cross_listed=cross, section_number=section))
    return out


class UNCHistorySource(CourseSource):
    """Reads every subject once (about 230 requests, spaced), then answers `fetch_sections(term)` from memory."""
    school_id = "unc"

    def __init__(self, subjects: list[str] | None = None, *, spacing: float = 1.2, retries: int = 3,
                 fetch: Callable[[str, dict | None], str] | None = None, sleep: Callable[[float], None] = time.sleep, progress=lambda *_: None):
        self._subjects, self.spacing, self.retries, self._sleep, self._progress = subjects, spacing, retries, sleep, progress
        self._fetch = fetch or self._http()
        self._data: dict[str, list[SectionRow]] | None = None

    def _http(self):
        import httpx
        client = httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True, timeout=45)

        def fetch(url: str, form: dict | None) -> str:
            r = client.post(url, data=form, headers={"Referer": BASE + PATH}) if form is not None else client.get(url)
            if r.status_code != 200:
                raise UNCHistoryError(f"HTTP {r.status_code} from {url}")
            return r.text
        return fetch

    def _load(self) -> dict[str, list[SectionRow]]:
        if self._data is not None:
            return self._data
        first = self._fetch(BASE + PATH, None)
        subjects = self._subjects or parse_subjects(first)
        token = csrf_token(first)
        data: dict[str, list[SectionRow]] = {}
        for i, subj in enumerate(subjects):
            last: Exception | None = None
            for attempt in range(self.retries):
                self._sleep(self.spacing * (attempt + 1))
                try:
                    html = self._fetch(BASE + PATH, {"csrfmiddlewaretoken": token, "subject": subj, "course_number": "", "academic_year": "",
                                                     "term_types": "Fall,Spring", "measure": "0", "filter-submit": ""})
                    res = parse_results(html, subj)
                    break
                except Exception as e:                  # noqa: BLE001  retried, then fatal for the whole read
                    last = e
            else:
                raise UNCHistoryError(f"subject {subj} failed after {self.retries} tries ({last}); nothing stored, because a partial read would look like a complete schedule")
            for term, rows in res.items():
                data.setdefault(term, []).extend(rows)
            self._progress(i + 1, len(subjects), subj)
        if not data:
            raise UNCHistoryError("the page returned no terms at all")
        self._data = data
        return data

    def terms(self) -> list[str]:
        from degreebuddy.offerings.labels import term_order
        return sorted(self._load(), key=term_order)

    def fetch_sections(self, term: str) -> list[SectionRow]:
        data = self._load()
        if term not in data:
            raise UNCHistoryError(f"term {term} was not on the page")
        return data[term]
