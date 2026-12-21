"""NC State adapter: the second school. Exercises the CourseLeaf differences (field names, plain-paragraph requisites, GEP tags,
one-letter subjects, several requirement tables per program page) and that the shared code accepts them."""
from degreebuddy.api.student_routes import EnrollmentIn
from degreebuddy.core.rules import CODE_RE
from degreebuddy.platforms import courseleaf as cl
from degreebuddy.schools import all_schools, get_school
from degreebuddy.schools.ncsu.adapter import NCSUAdapter, parse_gep_tags

COURSES = """<div class="courseblock"><div class="cols noindent">
<span class="text detail-coursecode text--semibold"><strong>CSC 216</strong></span>
<span class="text detail-title"><strong>Software Development Fundamentals</strong></span>
<span class="text detail-hours_html">(3 credit hours)</span></div>
<div class="noindent"><p class="courseblockextra">Second course in computing.</p></div>
<div class="noindent"><p class="courseblockextra">Prerequisite: <a class="bubblelink code" title="CSC 116">CSC 116</a> with a grade of C or better; Corequisite: CSC 217</p></div>
<div class="noindent"><p class="courseblockextra"><em>GEP Humanities, GEP Global Knowledge Co-requisite</em></p></div>
<div class="noindent"><p class="courseblockextra"><em>Typically offered in Fall and Spring</em></p></div></div>
<div class="courseblock"><div class="cols noindent">
<span class="text detail-coursecode"><strong>E 115</strong></span><span class="text detail-title"><strong>Intro to Engineering</strong></span>
<span class="text detail-hours_html">(1-3 credit hours)</span></div></div>"""

PROGRAM = """<html><head><title>Computer Science (BS) &lt; North Carolina State University</title></head><body><h1 class="page-title">University Catalog 2026-2027</h1>
<div id="planrequirementstextcontainer"><h2>Plan Requirements</h2>
<table class="sc_courselist"><tbody><tr class="areaheader"><td colspan="3">Math</td></tr>
<tr><td class="codecol"><a class="bubblelink code" title="MA 141">MA 141</a></td><td>Calculus I</td><td class="hourscol">4</td></tr></tbody></table>
<table class="sc_courselist"><tbody><tr><td class="codecol"><a class="bubblelink code" title="E 115">E 115</a></td><td>Intro</td><td class="hourscol">1</td></tr></tbody></table></div></body></html>"""


def adapter():
    return get_school("ncsu").make_adapter("<loc>https://catalog.ncsu.edu/course-descriptions/csc/</loc><loc>https://catalog.ncsu.edu/undergraduate/engineering/computer-science/computer-science-bs/</loc>"
                                          "<loc>https://catalog.ncsu.edu/undergraduate/engineering/computer-science/</loc><loc>https://catalog.ncsu.edu/undergraduate/gep-category-requirements/gep-humanities/</loc>"
                                          "<loc>https://catalog.ncsu.edu/graduate/engineering/computer-science/computer-science-ms/</loc>")


def test_registered_next_to_unc():
    assert {c.slug for c in all_schools()} == {"unc", "ncsu", "duke"}
    assert "ncsu.edu" in get_school("ncsu").email_domains


def test_url_selection():
    a = adapter()
    assert a.course_page_urls() == ["https://catalog.ncsu.edu/course-descriptions/csc/"]
    assert [u.rsplit("/", 2)[-2] for u in a.program_page_urls()] == ["computer-science-bs"]       # not the department page, not graduate programs, not GEP pages
    assert len(a.extra_page_urls()) == 1


def test_courses_requisite_paragraphs_gep_and_credit_ranges():
    cs = {c.code: c for c in adapter().parse_courses("u", COURSES)}
    c = cs["CSC 216"]
    assert c.credits_min == c.credits_max == 3
    assert c.requisites_text == "Prerequisite: CSC 116 with a grade of C or better; Corequisite: CSC 217"
    assert [r.code for r in c.requisites_refs] == ["CSC 116"]
    assert c.attributes["ncsu.gep"] == ["Humanities", "Global Knowledge Co-requisite"]
    assert c.attributes["ncsu.offered"] == ["Typically offered in Fall and Spring"]
    assert (cs["E 115"].credits_min, cs["E 115"].credits_max) == (1, 3) and cs["E 115"].subject == "E"


def test_gep_tag_parsing():
    assert parse_gep_tags(["Typically offered in Fall"]) == []
    assert parse_gep_tags(["GEP Interdisciplinary Perspectives"]) == ["Interdisciplinary Perspectives"]


def test_program_takes_name_from_title_and_reads_every_requirement_table():
    p = adapter().parse_program("https://catalog.ncsu.edu/undergraduate/engineering/computer-science/computer-science-bs/", PROGRAM)
    assert p.name == "Computer Science (BS)" and p.program_type == "major" and p.slug == "computer-science-bs"
    assert [c for r in p.rows for c in r.codes] == ["MA 141", "E 115"]
    for slug, kind in (("history-minor", "minor"), ("data-science-certificate", "certificate"), ("ai-concentration", "concentration")):
        assert adapter().parse_program(f"https://catalog.ncsu.edu/undergraduate/x/y/{slug}/", PROGRAM.replace("(BS)", "")).program_type == kind


def test_program_types():
    t = NCSUAdapter.program_type
    assert t("computer-science-bs", "Computer Science (BS)") == "major"
    assert t("architecture-bachelor", "Architecture (Bachelor): One-Year Professional Degree") == "concentration"
    assert t("x-bs-undeclared", "Business Administration (BS): Undeclared") == "concentration"
    assert t("africana-studies-program", "Africana Studies Program") == "other"
    assert t("biomedical-honors-program", "Biomedical Engineering Honors Program (Honors)") == "other"
    assert t("agribusiness-management-aas", "Agribusiness Management (AAS)") == "major"


def test_one_letter_subjects_are_valid_course_codes_everywhere():
    assert CODE_RE.match("E 115") and CODE_RE.match("MA 141") and CODE_RE.match("COMP 110")
    assert EnrollmentIn(code="e 115", term=0).code == "E 115"
    assert cl.expand_codes("E/MA 115") == ["E 115", "MA 115"]


def test_dual_level_and_graduate_only_courses():
    html = lambda code, hrs="(3 credit hours)": f'<div class="courseblock"><span class="detail-coursecode"><strong>{code}</strong></span><span class="detail-title"><strong>T</strong></span><span class="detail-hours_html">{hrs}</span></div>'
    cs = adapter().parse_courses("u", html("ADN 475/ADN 575") + html("WGS 739/SOC 739") + html("CSC 520") + html("ANT 202/SOC 202"))
    by = {c.code: c for c in cs}
    assert set(by) == {"ADN 475", "CSC 520", "ANT 202"}                      # 739 (graduate-only) is skipped; 500 stays (seniors may take it)
    assert by["ADN 475"].same_as == ["ADN 575"] and by["ANT 202"].same_as == ["SOC 202"]
