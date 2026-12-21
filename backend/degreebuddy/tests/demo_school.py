"""A made-up second school used to prove the pipeline is multi-school: a ~25-line adapter over the shared CourseLeaf layer."""
from __future__ import annotations
from degreebuddy.core.adapter import SchoolAdapter
from degreebuddy.core.model import Course, CourseRef, ProgramRaw, RequirementRow
from degreebuddy.platforms import courseleaf as cl
from degreebuddy.schools.base import SchoolConfig

SITEMAP = """<urlset><url><loc>https://cat.demo.edu/courses/comp/</loc></url><url><loc>https://cat.demo.edu/programs/cs-major/</loc></url></urlset>"""

def _link(code):
    return f'<a href="/x" title="{code}" class="bubblelink code">{code}</a>'

def course_block(code, title, hours, desc, req=""):
    r = f'<div class="noindent"><span class="text detail-requisites margin--default"><span class="label"><strong>Requisites: </strong></span>{req}</span></div>' if req else ""
    return (f'<div class="courseblock"><div class="cols noindent"><span class="text detail-code"><strong>{code}.</strong></span>'
            f'<span class="text detail-title"><strong>{title}.</strong></span><span class="text detail-hours"><strong>{hours} Credits.</strong></span></div>'
            f'<div class="noindent"><p class="courseblockextra">{desc}</p></div>{r}'
            f'<div class="noindent"><span class="text detail-grading_status"><span class="label"><strong>Grading Status: </strong></span>Letter grade.</span></div></div>')

def courses_html(version=1):
    req210 = f"Prerequisite, {_link('COMP 110')} with a grade of C or better." if version == 1 else f"Prerequisites, {_link('COMP 110')} and {_link('MATH 100')}."
    return ("<html><body>" + course_block("COMP 110", "Intro Programming", 3, "Learn to code.")
            + course_block("COMP 210", "Data Structures", 3, "Lists and trees.", req210)
            + course_block("MATH 100", "Pre-Calculus", 3, "Functions.") + "</body></html>")

PROGRAM_HTML = """<html><body><h1 class="page-title">Computer Science, B.S.</h1><div id="requirementstextcontainer">
<h2>Requirements</h2><table class="sc_courselist"><tbody>
<tr class="areaheader"><td colspan="2"><span class="courselistcomment areaheader">Core</span></td></tr>
<tr class="odd"><td class="codecol"><a href="/x" title="COMP 110" class="bubblelink code">COMP 110</a></td><td>Intro Programming</td><td class="hourscol">3</td></tr>
<tr class="even"><td class="codecol"><a href="/x" title="COMP 210" class="bubblelink code">COMP 210</a></td><td>Data Structures</td><td class="hourscol">3</td></tr>
</tbody></table></div></body></html>"""

class DemoAdapter(SchoolAdapter):
    school_id, catalog_year = "demo", "2026-27"
    def __init__(self, sitemap): self.sm = sitemap
    def course_page_urls(self): return ["https://cat.demo.edu/courses/comp/"]
    def program_page_urls(self): return ["https://cat.demo.edu/programs/cs-major/"]
    def extra_page_urls(self): return []
    def parse_courses(self, url, html):
        out = []
        for d in cl.parse_courseblocks(html):
            subj, _, num = d["code"].partition(" ")
            lo, hi = cl.parse_credits(d["hours"])
            out.append(Course(school_id="demo", catalog_year=self.catalog_year, code=d["code"], subject=subj, number=num, title=d["title"],
                              credits_min=lo, credits_max=hi, description=d["description"], requisites_text=d["requisites_text"],
                              requisites_refs=[CourseRef(code=c) for c in d["requisites_codes"]], grading=d["grading"], source_url=url))
        return out
    def parse_program(self, url, html):
        d = cl.parse_courselist(html)
        return ProgramRaw(school_id="demo", catalog_year=self.catalog_year, slug=url.rstrip("/").rsplit("/", 1)[-1], name=d["name"], program_type="major", url=url,
                          rows=[RequirementRow(**r) for r in d["rows"]], blocks=cl.parse_requirement_blocks(html))

DEMO = SchoolConfig(slug="demo", name="Demo University", catalog_year="2026-27", sitemap_url="https://cat.demo.edu/sitemap.xml",
                    make_adapter=lambda sm: DemoAdapter(sm), attribute_namespaces={"demo.area": "distribution areas"})

class FakeFetcher:
    def __init__(self, version=1):
        self.pages = {"https://cat.demo.edu/sitemap.xml": SITEMAP, "https://cat.demo.edu/courses/comp/": courses_html(version),
                      "https://cat.demo.edu/programs/cs-major/": PROGRAM_HTML}
    def get(self, url):
        return {"url": url, "status": 200 if url in self.pages else 404, "text": self.pages.get(url, "")}

REQ_210_V1 = {"root": {"type": "course", "code": "COMP 110", "min_grade": "C"}, "confidence": "high"}
REQ_210_V2 = {"root": {"type": "all_of", "children": [{"type": "course", "code": "COMP 110"}, {"type": "course", "code": "MATH 100"}]}, "confidence": "high"}
PROG_RULE = {"sections": [{"name": "Core", "root": {"type": "all_of", "children": [{"type": "course", "code": "COMP 110"}, {"type": "course", "code": "COMP 210"}]}}], "confidence": "high"}
