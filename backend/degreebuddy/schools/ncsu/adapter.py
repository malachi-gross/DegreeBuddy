"""NC State: everything specific to NC State lives in this folder.

NC State specifics (must NOT leak into core/):
  - GEP (General Education Program) categories, stored as attributes["ncsu.gep"]
  - one- and two-letter subject codes (E 115, MA 141), course pages per subject at /course-descriptions/<subject>/
  - requisites printed as plain paragraphs, requirements split across several tables on a "Plan Requirements" tab
  - concentrations are separate pages under their program
"""
from __future__ import annotations
import re
from collections import Counter
from bs4 import BeautifulSoup
from degreebuddy.core.adapter import SchoolAdapter
from degreebuddy.core.model import Course, CourseRef, ProgramRaw, RequirementRow
from degreebuddy.platforms import courseleaf as cl

BASE = "https://catalog.ncsu.edu"
GEP_URL = f"{BASE}/undergraduate/gep-category-requirements/"
SINGLE_CODE = re.compile(r"[A-Z]{1,6} \d{2,4}[A-Z]{0,2}")
# The tab that holds the requirements. Most pages use the first name; the others were typed by hand in the catalog's editor.
REQUIREMENT_TABS = ("planrequirements", "programrequirements", "degreerequirements", "newitem")
GRAD_ONLY_FROM = 600          # NC State numbers graduate-only courses 600 and up; 500-level courses are open to seniors


def parse_gep_tags(emphasis: list[str]) -> list[str]:
    """['GEP Interdisciplinary Perspectives', 'Typically offered ...'] -> ['Interdisciplinary Perspectives'].
    A course can carry several ('GEP Humanities, GEP Global Knowledge Co-requisite')."""
    out: list[str] = []
    for e in emphasis:
        if not e.startswith("GEP"):
            continue
        for part in re.split(r"\s*(?:,|;|\band\b)\s*(?=GEP\b)", e):
            t = re.sub(r"^GEP\s+", "", part).strip(" .")
            if t and t not in out:
                out.append(t)
    return out


class NCSUAdapter(SchoolAdapter):
    school_id = "ncsu"
    catalog_year = "2026-27"

    def __init__(self, sitemap_xml: str):
        self.urls = re.findall(r"<loc>(.*?)</loc>", sitemap_xml)

    def course_page_urls(self):
        return sorted(u for u in self.urls if re.search(r"/course-descriptions/[a-z0-9]+/$", u))

    def program_page_urls(self):
        # /undergraduate/<college>/<department>/<program>/ ; department landing pages are one level up
        return sorted(u for u in self.urls if re.fullmatch(rf"{re.escape(BASE)}/undergraduate/[a-z0-9-]+/[a-z0-9-]+/[a-z0-9-]+/", u)
                      and "/gep-category-requirements/" not in u and "/academic-policies-procedures/" not in u)

    def extra_page_urls(self):
        return sorted(u for u in self.urls if u.startswith(GEP_URL))

    # --- parsing -------------------------------------------------------
    def parse_courses(self, url, html):
        out = []
        for d in cl.parse_courseblocks(html):
            # NC State prints cross-listed and dual-level courses as 'ADN 475/ADN 575': one course, first code is primary
            codes = SINGLE_CODE.findall(d["code"]) or [d["code"]]
            if all(int(re.match(r"\d+", c.partition(" ")[2]).group()) >= GRAD_ONLY_FROM for c in codes if re.match(r"\d+", c.partition(" ")[2])) \
                    and all(re.match(r"\d", c.partition(" ")[2]) for c in codes):
                continue                                                  # graduate-only: not part of an undergraduate four-year plan
            d = {**d, "code": codes[0], "same_as": list(dict.fromkeys([*d["same_as"], *codes[1:]]))}
            subj, _, num = d["code"].partition(" ")
            lo, hi = cl.parse_credits(d["hours"])
            attrs: dict[str, list[str]] = {}
            gep = parse_gep_tags(d["emphasis"])
            if gep:
                attrs["ncsu.gep"] = gep
            offered = next((e for e in d["emphasis"] if e.lower().startswith(("typically offered", "this course is offered"))), None)
            if offered:
                attrs["ncsu.offered"] = [offered]
            out.append(Course(
                school_id=self.school_id, catalog_year=self.catalog_year, code=d["code"], subject=subj, number=num,
                title=d["title"], credits_min=lo, credits_max=hi, description=d["description"],
                requisites_text=d["requisites_text"], requisites_refs=[CourseRef(code=c) for c in d["requisites_codes"]],
                grading=d["grading"], repeat_rules=d["repeat_rules"], same_as=d["same_as"], attributes=attrs, source_url=url))
        return out

    def parse_program(self, url, html):
        soup = BeautifulSoup(html, "lxml")
        d = cl.parse_courselist(html)
        title = cl.clean(soup.title.get_text()).split(" < ")[0] if soup.title else ""
        rows = [r for t in soup.select("table.sc_courselist") for r in cl.table_rows(t)]
        tab = next((t for t in REQUIREMENT_TABS if soup.select_one(f"#{t}textcontainer")), REQUIREMENT_TABS[0])
        # the engineering and natural resources pages print their required courses only as a semester grid on this tab
        blocks = cl.parse_requirement_blocks(html, container=f"#{tab}textcontainer", grids=True)
        if not rows and not blocks:
            return None
        slug = url.rstrip("/").rsplit("/", 1)[-1]
        ptype = self.program_type(slug, title)
        return ProgramRaw(
            school_id=self.school_id, catalog_year=self.catalog_year, slug=slug, name=title or d["name"], program_type=ptype, url=url,
            rows=[RequirementRow(**r) for r in rows], footnotes=d["footnotes"], blocks=blocks, intro_text=d["intro_text"], sample_plan=d["sample_plan"])

    @staticmethod
    def program_type(slug: str, title: str) -> str:
        """'Computer Science (BS)' is a major; 'Computer Science (BS): Cybersecurity Concentration' and other variants after a colon
        are concentrations; names with no degree in them ('Africana Studies Program', honors programs) are 'other'."""
        degree = re.search(r"\((?:B[A-Z]{1,5}|AAS|Bachelor)\)(\s*:.*)?$", title)
        if "concentration" in slug or (degree and degree.group(1)):
            return "concentration"
        if "minor" in slug:
            return "minor"
        if "certificate" in slug:
            return "certificate"
        return "major" if degree else "other"

    # --- frameworks -----------------------------------------------------
    def framework_programs(self, pages, courses):
        """GEP: the overview page plus one page per category. Which courses count for a category is not printed on those pages;
        it is recovered from the course attribute (the 'GEP <category>' line on each course)."""
        main = pages.get(GEP_URL)
        if main is None:
            return []
        blocks = cl.parse_requirement_blocks(main, container="#textcontainer")
        for url in sorted(u for u in pages if u != GEP_URL):
            html = pages[url]
            h1 = BeautifulSoup(html, "lxml").title
            blocks.append({"kind": "category_page", "url": url, "name": cl.clean(h1.get_text()).split(" < ")[0] if h1 else url,
                           "text_blocks": [x for x in cl.parse_requirement_blocks(html, container="#textcontainer") if x["kind"] in ("text", "heading")]})
        counts = Counter(t for c in courses.values() for t in c.attributes.get("ncsu.gep", []))
        blocks.append({"kind": "attribute_tags", "attribute": "ncsu.gep", "counts": dict(counts.most_common())})
        return [ProgramRaw(school_id=self.school_id, catalog_year=self.catalog_year, slug="general-education-program",
                           name="General Education Program (GEP)", program_type="gen_ed", url=GEP_URL, blocks=blocks)]
