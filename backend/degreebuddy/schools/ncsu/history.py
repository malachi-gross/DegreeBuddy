"""NC State's public Class Search (webappprd.acs.ncsu.edu/php/coursecat/) as a CourseSource.

The page is a thin shell: `subjects.php` lists the subjects a term has, and `search.php` returns the section tables for one subject and
term (a subject is required, so a term costs one request per subject). Terms use the school's own code: 2268 is Fall 2026 (2, then the
year, then 1 spring / 6 and 7 summer / 8 fall). Only fall and spring are read.

Traps (ROADMAP section 5): a time of `TBD` (online sections too) means no fixed time, not a conflict. Seat numbers are NOT stored: the
registrar permission recorded for this project covers course and history pages, and seats have not been confirmed. A failing subject
fails the term, because a stored term is treated as the term's complete schedule."""
from __future__ import annotations
import json
import re
import time
from typing import Callable
from bs4 import BeautifulSoup
from degreebuddy.core.adapter import CourseSource
from degreebuddy.core.model import SectionRow

BASE = "https://webappprd.acs.ncsu.edu/php/coursecat/"
USER_AGENT = "DegreeBuddy-research (course history reader; degreebuddy.com)"
DAYS = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4, "Saturday": 5, "Sunday": 6}
COMPONENT = {"Lec": "lecture", "Lab": "lab", "Dis": "discussion", "Rec": "discussion", "Stu": "other"}
TIME = re.compile(r"(\d{1,2}):(\d{2}) ([AP]M) - (\d{1,2}):(\d{2}) ([AP]M)")
STRM = re.compile(r"^2(\d{2})([1678])$")


class NCSUHistoryError(RuntimeError):
    pass


def strm_to_term(strm: str) -> str | None:
    """"2268" -> "2026-fall"; summer terms and anything else -> None (not counted)."""
    m = STRM.match(strm)
    if not m or m.group(2) not in ("1", "8"):
        return None
    return f"{2000 + int(m.group(1))}-{'spring' if m.group(2) == '1' else 'fall'}"


def term_to_strm(term: str) -> str:
    year, _, season = term.partition("-")
    return f"2{int(year) - 2000:02d}{'1' if season == 'spring' else '8'}"


def parse_term_menu(index_html: str) -> tuple[dict[str, str], str | None]:
    """({term code: strm} for every fall and spring in the menu, the strm the page treats as current/upcoming)."""
    soup = BeautifulSoup(index_html, "lxml")
    sel = soup.select_one("select#strm")
    if sel is None:
        raise NCSUHistoryError("term menu not found: the page layout changed")
    terms = {t: o["value"] for o in sel.find_all("option") if o.get("value") and (t := strm_to_term(o["value"]))}
    cur = soup.select_one("#current_strm")
    current = (cur.get("value") if cur else None) or next((o["value"] for o in sel.find_all("option") if o.has_attr("selected")), None)
    if not terms:
        raise NCSUHistoryError("no fall or spring terms in the menu")
    return terms, current


def parse_subjects(subjects_json: str) -> list[str]:
    d = json.loads(subjects_json)
    try:
        return [s.split(" - ")[0].strip() for s in json.loads(d["subj_js"])]
    except (KeyError, TypeError, ValueError) as e:
        raise NCSUHistoryError(f"subject list not understood: {e}")


def _status(text: str) -> str:
    t = text.lower()
    if "cancel" in t:
        return "cancelled"
    if "wait" in t:
        return "waitlist"
    if "closed" in t:
        return "closed"
    return "open"                                   # Open, Reserved


def _clock(h: str, m: str, ap: str) -> str:
    hh = int(h) % 12 + (12 if ap == "PM" else 0)
    return f"{hh:02d}:{m}"


def parse_search(search_json: str, subject: str) -> list[SectionRow]:
    """The sections in one subject's answer. Seats are deliberately left unread."""
    d = json.loads(search_json)
    html = d.get("html") or ""
    if d.get("error"):                               # an error answer still carries placeholder html: never read it as "no sections"
        raise NCSUHistoryError(f"search for {subject} failed: {str(d['error'])[:120]}")
    soup = BeautifulSoup(html, "lxml")
    out: list[SectionRow] = []
    for c in soup.select("section.course"):
        h1 = c.find("h1")
        m = re.match(r"([A-Z&]{1,6})\s+(\d{2,3}[A-Z]{0,2})\b", h1.get_text(" ", strip=True) if h1 else "")
        if not m:
            raise NCSUHistoryError(f"course heading not understood in {subject}")
        code = f"{m.group(1)} {m.group(2)}"
        for tr in c.select("table.section-table tr")[1:]:
            tds = tr.find_all("td")
            if len(tds) < 5:
                continue
            number = tds[0].get_text(strip=True)
            comp = COMPONENT.get(tds[1].get_text(strip=True), "other")
            when = tds[4]
            text = re.sub(r"\s+", " ", when.get_text(" ")).strip()
            meetings: list[dict] = []
            tm = TIME.search(text)
            if tm and "TBD" not in text:
                days = sorted({DAYS[a["title"].split(" - ")[0]] for li in when.select("li.meet") if (a := li.find("abbr")) and a.get("title", "").split(" - ")[0] in DAYS})
                meetings = [{"days": days, "start": _clock(*tm.group(1, 2, 3)), "end": _clock(*tm.group(4, 5, 6))}]
            mode = "online" if re.search(r"online|distance", tds[5].get_text(" ").lower() if len(tds) > 5 else "") else "in-person"
            out.append(SectionRow(course_code=code, section_number=number, component=comp, meetings=meetings, mode=mode, status=_status(tds[3].get_text(" "))))
    return out


class NCSUHistorySource(CourseSource):
    school_id = "ncsu"

    def __init__(self, *, spacing: float = 1.2, retries: int = 3, fetch: Callable[[str, dict | None], str] | None = None,
                 sleep: Callable[[float], None] = time.sleep, progress=lambda *_: None, window: int = 5):
        self.spacing, self.retries, self._sleep, self._progress, self.window = spacing, retries, sleep, progress, window
        self._fetch = fetch or self._http()
        self._menu: tuple[dict[str, str], str | None] | None = None

    def _http(self):
        import httpx
        client = httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True, timeout=90)

        def fetch(path: str, form: dict | None) -> str:
            r = client.post(BASE + path, data=form) if form is not None else client.get(BASE + path)
            if r.status_code != 200:
                raise NCSUHistoryError(f"HTTP {r.status_code} from {path}")
            return r.text
        return fetch

    def _tries(self, path: str, form: dict | None, what: str) -> str:
        last: Exception | None = None
        for attempt in range(self.retries):
            self._sleep(self.spacing * (attempt + 1))
            try:
                return self._fetch(path, form)
            except Exception as e:                      # noqa: BLE001
                last = e
        raise NCSUHistoryError(f"{what} failed after {self.retries} tries ({last})")

    def menu(self) -> tuple[dict[str, str], str | None]:
        if self._menu is None:
            self._menu = parse_term_menu(self._fetch("index.php", None))
        return self._menu

    def terms(self) -> list[str]:
        """Every term worth reading: the last `window` falls and springs already run, plus any later one the school has published."""
        from degreebuddy.offerings.labels import season_of, term_order
        terms, current = self.menu()
        cur = strm_to_term(current) if current else None
        past = [t for t in terms if cur is None or term_order(t) < term_order(cur)]
        keep = {t for s in ("fall", "spring") for t in sorted((x for x in past if season_of(x) == s), key=term_order)[-self.window:]}
        later = {t for t in terms if t not in past}
        return sorted(keep | later, key=term_order)

    def is_announced(self, term: str) -> bool:
        terms, current = self.menu()
        from degreebuddy.offerings.labels import term_order
        cur = strm_to_term(current) if current else None
        return cur is not None and term_order(term) >= term_order(cur)

    def fetch_sections(self, term: str) -> list[SectionRow]:
        terms, current = self.menu()
        if term not in terms:
            raise NCSUHistoryError(f"term {term} is not in the school's menu")
        strm = terms[term]
        subjects = parse_subjects(self._tries("subjects.php", {"strm": strm}, f"subject list for {term}"))
        rows: list[SectionRow] = []
        for i, subj in enumerate(subjects):
            form = {"term": strm, "subject": subj, "course-career": "", "course-inequality": "=", "course-number": "", "session": "",
                    "start-time-inequality": "<=", "start-time": "", "end-time-inequality": "<=", "end-time": "", "instructor-name": "", "current_strm": current or strm}
            raw = self._tries("search.php", form, f"{term} {subj}")
            echoed = (json.loads(raw).get("json") or {}).get("inputs", {}).get("term")
            if echoed != strm:                          # the term on the answer must be the term asked for
                raise NCSUHistoryError(f"asked for {term} ({strm}) but the answer says {echoed}")
            rows.extend(parse_search(raw, subj))
            self._progress(term, i + 1, len(subjects), subj)
        if not rows:
            raise NCSUHistoryError(f"{term} returned no sections at all")
        return rows
