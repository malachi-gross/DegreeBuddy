from degreebuddy.core.model import Course
from degreebuddy.db.models import Program
from degreebuddy.ingest import crawl, load, parse
from degreebuddy.schools.unc.adapter import UNCAdapter, parse_gen_ed_tags
from degreebuddy.tests.demo_school import DEMO, DemoAdapter, FakeFetcher

MAIN = "https://catalog.unc.edu/undergraduate/ideas-in-action/"
MAIN_HTML = '<html><body><div id="textcontainer"><h1>IDEAs in Action</h1><p>Students take one course for each Focus Capacity.</p></div></body></html>'
CAT_HTML = ('<html><body><h1 class="page-title">Engagement with the Human Past</h1><div id="requirementstextcontainer">'
            '<p>Engagement with the Human Past (FC-PAST) is a required Focus Capacity.</p><h2>Approved Courses</h2>'
            '<table class="sc_courselist"><tbody>'
            '<tr><td class="codecol"><a title="HIST 128" class="bubblelink code">HIST 128</a></td><td>World History</td><td class="hourscol">3</td></tr>'
            '<tr><td class="codecol"><a title="ANTH 101" class="bubblelink code">ANTH 101</a></td><td>Anthropology</td><td class="hourscol">3</td></tr>'
            '</tbody></table></div></body></html>')


def course(code, tags):
    s, n = code.split()
    return Course(school_id="unc", catalog_year="2026-27", code=code, subject=s, number=n, title=code, credits_min=3, credits_max=3, attributes={"unc.gen_ed": tags} if tags else {})


def test_gen_ed_tags_split_compounds_and_annotations():
    assert parse_gen_ed_tags("FC-AESTH or FC-PAST.") == ["FC-AESTH", "FC-PAST"]
    assert parse_gen_ed_tags("FY-LAUNCH (only designated sections).") == ["FY-LAUNCH"]


def test_unc_framework_document_carries_category_pages_and_tag_evidence():
    courses = {c.code: c for c in [course("HIST 128", ["FC-PAST", "FC-AESTH"]), course("ANTH 101", ["FC-PAST"]), course("MATH 231", [])]}
    progs = UNCAdapter("<urlset/>").framework_programs({MAIN: MAIN_HTML, MAIN + "human-past/": CAT_HTML}, courses)
    assert len(progs) == 1 and progs[0].program_type == "gen_ed" and progs[0].slug == "ideas-in-action"
    cat = next(b for b in progs[0].blocks if b["kind"] == "category_page")
    assert cat["name"] == "Engagement with the Human Past" and cat["approved_course_count"] == 2
    assert cat["attribute_tags_on_those_courses"]["FC-PAST"] == 2          # the category's own code: count == approved courses
    tags = next(b for b in progs[0].blocks if b["kind"] == "attribute_tags")
    assert tags["counts"] == {"FC-PAST": 2, "FC-AESTH": 1}


def test_no_framework_when_school_has_none_or_page_missing():
    assert UNCAdapter("<urlset/>").framework_programs({}, {}) == []
    assert DemoAdapter("").framework_programs({}, {}) == []                # default hook: nothing


def test_pipeline_loads_framework_as_gen_ed_program(session):
    class WithFramework(DemoAdapter):
        def extra_page_urls(self): return ["https://cat.demo.edu/gened/"]
        def framework_programs(self, pages, courses):
            from degreebuddy.core.model import ProgramRaw
            assert "https://cat.demo.edu/gened/" in pages and "COMP 110" in courses     # pages and courses both reach the hook
            return [ProgramRaw(school_id="demo", catalog_year="2026-27", slug="gen-ed", name="Gen Ed", program_type="gen_ed", url="u", blocks=[{"kind": "text", "text": "x"}])]
    import dataclasses
    cfg = dataclasses.replace(DEMO, make_adapter=lambda sm: WithFramework(sm))
    fetcher = FakeFetcher(); fetcher.pages["https://cat.demo.edu/gened/"] = "<html></html>"
    run = crawl.crawl(session, cfg, fetcher)
    parsed = parse.parse_run(session, cfg, run.id)
    ed, _ = load.load_edition(session, cfg, parsed, run.id)
    p = session.query(Program).filter_by(edition_id=ed.id, slug="gen-ed").one()
    assert p.kind == "gen_ed" and p.blocks
