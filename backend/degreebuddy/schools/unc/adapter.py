"""UNC Chapel Hill: everything specific to UNC lives in this folder.

UNC-only concepts (must NOT leak into core/):
  - IDEAs in Action gen-ed framework (FY-SEMINAR, FC-*, ...), stored as attributes["unc.gen_ed"]
  - Program slugs like *-major-bs / *-minor / *-certificate
  - "Rules & Requirements" block and catalog year naming
"""
from __future__ import annotations
import re
from collections import Counter
from bs4 import BeautifulSoup
from degreebuddy.core.adapter import SchoolAdapter
from degreebuddy.core.model import Course, CourseRef, ProgramRaw, RequirementRow
from degreebuddy.platforms import courseleaf as cl

BASE = "https://catalog.unc.edu"


def parse_gen_ed_tags(raw: str) -> list[str]:
    """'FC-AESTH or FC-PAST' -> both codes (course counts for either, one at a time);
    'FY-LAUNCH (only designated sections)' -> FY-LAUNCH. Annotations are dropped here and
    kept in the course's unc.gen_ed_note attribute by the caller if needed."""
    raw = re.sub(r"\([^)]*\)", "", raw)
    parts = re.split(r"\s*(?:,|;|\bor\b|\band\b)\s*", raw.strip(" ."))
    return list(dict.fromkeys(p.strip(" .") for p in parts if p.strip(" .")))


class UNCAdapter(SchoolAdapter):
    school_id = "unc"
    catalog_year = "2026-27"

    def __init__(self, sitemap_xml: str):
        self.urls = re.findall(r"<loc>(.*?)</loc>", sitemap_xml)

    def course_page_urls(self):
        return sorted(u for u in self.urls if re.search(r"/courses/[a-z0-9]+/$", u))

    def program_page_urls(self):
        return sorted(u for u in self.urls if "/undergraduate/programs-study/" in u and not u.endswith("/programs-study/"))

    def extra_page_urls(self):
        keep = ("/undergraduate/ideas-in-action/", "/undergraduate/degree-requirements/", "/policies-procedures/credit-evaluation/", "/academic-calendar/")
        return sorted(u for u in self.urls if any(k in u for k in keep))

    # --- parsing -------------------------------------------------------
    def parse_courses(self, url, html):
        out = []
        for d in cl.parse_courseblocks(html):
            subj, _, num = d["code"].partition(" ")
            lo, hi = cl.parse_credits(d["hours"])
            attrs: dict[str, list[str]] = {}
            gen_ed = d["extras"].get("idea_action")
            if gen_ed:
                attrs["unc.gen_ed"] = parse_gen_ed_tags(gen_ed)
            for k, v in d["extras"].items():
                if k != "idea_action" and v:
                    attrs[f"unc.{k}"] = [v]
            out.append(Course(
                school_id=self.school_id, catalog_year=self.catalog_year, code=d["code"], subject=subj, number=num,
                title=d["title"], credits_min=lo, credits_max=hi, description=d["description"],
                requisites_text=d["requisites_text"], requisites_refs=[CourseRef(code=c) for c in d["requisites_codes"]],
                grading=d["grading"], repeat_rules=d["repeat_rules"], same_as=d["same_as"], attributes=attrs, source_url=url))
        return out

    def parse_program(self, url, html):
        d = cl.parse_courselist(html)
        if not d["rows"] and not d["name"]:
            return None
        slug = url.rstrip("/").rsplit("/", 1)[-1]
        ptype = next((t for t, pat in (("major", r"-major"), ("minor", r"-minor"), ("certificate", r"certificate")) if re.search(pat, slug)), None)
        return ProgramRaw(
            school_id=self.school_id, catalog_year=self.catalog_year, slug=slug, name=d["name"], program_type=ptype, url=url,
            rows=[RequirementRow(**r) for r in d["rows"]], footnotes=d["footnotes"], blocks=cl.parse_requirement_blocks(html), intro_text=d["intro_text"], sample_plan=d["sample_plan"])


    # --- frameworks -----------------------------------------------------
    GEN_ED_URL = f"{BASE}/undergraduate/ideas-in-action/"

    def framework_programs(self, pages, courses):
        """IDEAs in Action: the main page plus one sub-page per category. Category codes are not printed
        on the framework page; they are recovered from data: the tag that appears on every course a
        category page approves (see attribute_tags_on_those_courses)."""
        main = pages.get(self.GEN_ED_URL)
        if main is None:
            return []
        blocks = cl.parse_requirement_blocks(main)
        for url in sorted(u for u in pages if u.startswith(self.GEN_ED_URL) and u != self.GEN_ED_URL):
            html = pages[url]
            b = cl.parse_requirement_blocks(html)
            h1 = BeautifulSoup(html, "lxml").find("h1")
            table = {c for x in b if x["kind"] == "table" for r in x["rows"] for c in r.get("codes", [])}
            tags = Counter(t for c in table for t in (courses[c].attributes.get("unc.gen_ed", []) if c in courses else []))
            blocks.append({
                "kind": "category_page", "url": url, "name": cl.clean(h1.get_text(" ")) if h1 else url,
                "text_blocks": [x for x in b if x["kind"] in ("text", "heading")],
                "footnotes": [x for x in b if x["kind"] == "footnotes"][:1],
                "approved_course_count": len(table),
                "attribute_tags_on_those_courses": dict(tags.most_common(6)),
                "sample_approved_codes": sorted(table)[:5]})
        counts = Counter(t for c in courses.values() for t in c.attributes.get("unc.gen_ed", []))
        blocks.append({"kind": "attribute_tags", "attribute": "unc.gen_ed", "counts": dict(counts.most_common())})
        return [ProgramRaw(school_id=self.school_id, catalog_year=self.catalog_year, slug="ideas-in-action",
                           name="IDEAs in Action General Education", program_type="gen_ed", url=self.GEN_ED_URL, blocks=blocks)]


class UNCArchiveAdapter(UNCAdapter):
    """An earlier catalog year from catalog.unc.edu/archives/<year>/. The archive's sitemap lists the live paths, so they are moved under the archive prefix."""

    def __init__(self, sitemap_xml: str, label: str):
        y = int(label[:4])
        self.prefix = f"/archives/{y}-{y + 1}"
        self.catalog_year = label
        super().__init__(sitemap_xml)
        self.urls = [u if self.prefix in u else u.replace(BASE, BASE + self.prefix, 1) for u in self.urls]
        self.GEN_ED_URL = f"{BASE}{self.prefix}/undergraduate/ideas-in-action/"
