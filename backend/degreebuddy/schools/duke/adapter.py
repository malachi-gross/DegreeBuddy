"""Duke: everything specific to Duke lives in this folder.

Duke specifics (must NOT leak into core/):
  - the undergraduate bulletin is a Coursedog catalog (JSON, see platforms/coursedog.py), not CourseLeaf pages
  - credits are COURSE UNITS: a standard course is 1.0 and a degree is 34 units (not credit hours / 120)
  - subject codes are long names (COMPSCI 201, BIOLOGY 201L); pre-matriculation credit has codes like CHEM 20, MATH 21
  - curriculum tags ("CCI", "ALP", "CZ", ...) come with each course, stored as attributes["duke.curriculum"]
  - program requirements are HTML text on a program's catalog page (program records themselves are empty)
"""
from __future__ import annotations
import re
from collections import Counter
from bs4 import BeautifulSoup, NavigableString, Tag
from degreebuddy.core.adapter import SchoolAdapter
from degreebuddy.core.model import Course, ProgramRaw

CATALOG_YEAR = "2026-27"
BULLETIN = "https://undergraduate.bulletins.duke.edu"
PROGRAM_TITLE = re.compile(r"^(?P<name>.*?)\s*\((?P<code>(?:U|K)-[A-Z0-9.-]+)\)\s*$")
TAG = re.compile(r"^[A-Z]+ - ([A-Z0-9]+) \((?:\1 - )?\(\1\) (.*)\)$")      # 'USE - ALP (ALP - (ALP) Arts, Literature & Performance)' or 'USE - SS ((SS) Social Sciences)'
KIND = {"Major": "major", "Primary": "major", "Secondary": "major", "Minor": "minor", "Certificate": "certificate"}
GEN_ED_PAGE = "B.3. Trinity College Degree Requirements"


def curriculum_tags(raw: list[str]) -> dict[str, str]:
    """{'ALP': 'Arts, Literature & Performance', ...} from a course's attribute strings."""
    out = {}
    for a in raw:
        m = TAG.match(a)
        if m:
            out[m.group(1)] = m.group(2)
    return out


REQ_START = re.compile(r"(?<![A-Za-z] )\b(?:Prerequisites?|Corequisites?|Prerequisites? or corequisites?)\s*:", re.I)
REQ_TAIL = re.compile(r"^(?:Instructor|Consent|Permission|Seniors?|Juniors?|Sophomores?|First-year|Open only)\b")
SENTENCE = re.compile(r"(?<=\.)\s+(?=[A-Z])")


def requisite_text(description: str) -> str:
    """Duke prints prerequisites inside the course description ("Prerequisite: Computer Science 101 or 116. Instructor consent
    required."), not in a field. Take that sentence, plus an immediately following consent / standing / open-to note.
    A merely recommended prerequisite is advice, not a rule, so it is left out."""
    d = " ".join((description or "").split())
    for m in REQ_START.finditer(d):
        if re.search(r"\bRecommended\s+$", d[:m.start()], re.I):
            continue
        sents = SENTENCE.split(d[m.start():])
        out = [sents[0]]
        for t in sents[1:]:
            if not REQ_TAIL.match(t):
                break
            out.append(t)
        return " ".join(out).strip()
    return ""


def course_from_json(d: dict) -> Course | None:
    subj, num = (d.get("subjectCode") or "").strip(), (d.get("courseNumber") or "").strip()
    if not subj or not num:
        return None
    ch = (d.get("credits") or {}).get("creditHours") or {}
    lo, hi = float(ch.get("min", 1) or 0), float(ch.get("max", ch.get("min", 1)) or 0)
    attrs: dict[str, list[str]] = {}
    tags = list(curriculum_tags(d.get("attributes") or []))
    if tags:
        attrs["duke.curriculum"] = tags
    if d.get("courseTypicallyOffered"):
        attrs["duke.offered"] = [d["courseTypicallyOffered"].strip()]
    title = (d.get("longName") or d.get("name") or "").strip()
    return Course(school_id="duke", catalog_year=CATALOG_YEAR, code=f"{subj} {num}", subject=subj, number=num, title=title,
                  credits_min=min(lo, hi), credits_max=max(lo, hi), description=(d.get("description") or "").strip(), requisites_text=requisite_text(d.get("description") or ""),
                  grading=d.get("gradeMode") or None, repeat_rules="repeatable" if (d.get("credits") or {}).get("repeatable") else None,
                  attributes=attrs, source_url=BULLETIN + "/courses")


def _text(el: Tag) -> str:
    return re.sub(r"\s+", " ", el.get_text(" ")).replace("\xa0", " ").strip()


def html_blocks(html: str) -> list[dict]:
    """Ordered heading / text blocks. Lists keep their nesting as indented bullet lines so a reader (or an LLM) sees
    the page the way a student would; tables become one line per row. Nothing is interpreted."""
    soup = BeautifulSoup(html or "", "lxml")
    out: list[dict] = []

    def lines(ul: Tag, depth: int = 0) -> list[str]:
        res = []
        for li in ul.find_all("li", recursive=False):
            own = " ".join(_text(c) if isinstance(c, Tag) else str(c).strip() for c in li.children
                           if not (isinstance(c, Tag) and c.name in ("ul", "ol")) and (not isinstance(c, NavigableString) or str(c).strip()))
            if own.strip():
                res.append("  " * depth + "- " + own.strip())
            for sub in li.find_all(["ul", "ol"], recursive=False):
                res += lines(sub, depth + 1)
        return res

    def walk(el: Tag):
        for ch in el.children:
            if not isinstance(ch, Tag):
                continue
            if ch.name in ("h1", "h2", "h3", "h4", "h5", "h6"):
                t = _text(ch)
                if t:
                    out.append({"kind": "heading", "level": int(ch.name[1]), "text": t})
            elif ch.name in ("ul", "ol"):
                t = "\n".join(lines(ch))
                if t:
                    out.append({"kind": "text", "text": t})
            elif ch.name == "table":
                rows = [" | ".join(_text(c) for c in tr.find_all(["td", "th"])) for tr in ch.find_all("tr")]
                t = "\n".join(r for r in rows if r.strip(" |"))
                if t:
                    out.append({"kind": "text", "text": t})
            elif ch.name == "p":
                t = _text(ch)
                if t:
                    out.append({"kind": "text", "text": t})
            else:
                walk(ch)

    root = soup.body or soup
    walk(root)
    return out


def program_from_page(page: dict, record: dict | None) -> ProgramRaw | None:
    m = PROGRAM_TITLE.match((page.get("name") or "").strip())
    if not m or not (page.get("content") or "").strip():
        return None
    code, blocks = m.group("code"), html_blocks(page["content"])
    if not blocks:
        return None
    ptype = KIND.get((record or {}).get("type", ""), "other")
    return ProgramRaw(school_id="duke", catalog_year=CATALOG_YEAR, slug=code.lower(), name=m.group("name").strip(), program_type=ptype,
                      url=f"{BULLETIN}/programs/{code}", blocks=blocks)


def framework_from_pages(pages: dict[str, dict], courses: dict[str, Course]) -> list[ProgramRaw]:
    """Trinity's curriculum page, with the tag counts, as the school's general-education framework."""
    page = next((p for p in pages.values() if (p.get("name") or "").strip() == GEN_ED_PAGE), None)
    if page is None:
        return []
    blocks = html_blocks(page["content"])
    counts = Counter(t for c in courses.values() for t in c.attributes.get("duke.curriculum", []))
    blocks.append({"kind": "attribute_tags", "attribute": "duke.curriculum", "counts": dict(counts.most_common())})
    return [ProgramRaw(school_id="duke", catalog_year=CATALOG_YEAR, slug="trinity-curriculum", name="Trinity College Curriculum",
                       program_type="gen_ed", url=f"{BULLETIN}/pages/{page.get('id', '')}", blocks=blocks)]


class DukeAdapter(SchoolAdapter):
    """Duke's data arrives as JSON (see tools/load_duke.py), not as crawled pages, so the page-based hooks are empty."""
    school_id = "duke"
    catalog_year = CATALOG_YEAR

    def __init__(self, sitemap_xml: str = ""):
        pass

    def course_page_urls(self): return []
    def program_page_urls(self): return []
    def extra_page_urls(self): return []
    def parse_courses(self, url, html): return []
    def parse_program(self, url, html): return None
