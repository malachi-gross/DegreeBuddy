"""Course search: what a student types -> which courses come back, and in what order. Runs on SQLite, and on Postgres with TEST_DATABASE_URL."""
import pytest
from fastapi.testclient import TestClient
from degreebuddy.api.app import create_app
from degreebuddy.api.course_search import search_words
from degreebuddy.db.models import CatalogEdition, Course, School
from degreebuddy.db.session import make_session_factory
from degreebuddy.schools import all_schools
from degreebuddy.tests.dbutil import test_engine

COURSES = [  # code, title, description
    ("ASIA 69", "Emotion in Asia", "Draws on psychology, history and state policy."),
    ("BUSI 550", "People Analytics", "Computer tools for managers."),
    ("CHEM 101", "General Descriptive Chemistry I", "Atoms."),
    ("CHEM 251", "Introduction to Inorganic Chemistry", "Metals."),
    ("CHEM 261", "Introduction to Organic Chemistry I", "Carbon."),
    ("CHEM 262", "Introduction to Organic Chemistry II", "More carbon."),
    ("CHEM 262L", "Laboratory in Organic Chemistry", "Glassware."),
    ("COMP 110", "Introduction to Programming", "Learn to code."),
    ("COMP 550", "Algorithms and Analysis", "Proofs."),
    ("COMP 651", "Computational Geometry", "Prerequisite, COMP 550."),
    ("EDUC 408", "Educational Psychology", "Learning."),
    ("ENGL 105", "Composition and Rhetoric", "Writing."),
    ("GEOL 707", "Calcareous Nannofossils", "Very small fossils."),
    ("HIST 373", "The United States in World War II", "The home front."),
    ("MATH 130", "Precalculus Mathematics", "Functions."),
    ("MATH 231", "Calculus of Functions of One Variable I", "Limits."),
    ("MATH 231L", "Calculus I Corequisite", "Extra practice."),
    ("MATH 232", "Calculus of Functions of One Variable II", "Integrals."),
    ("MATH 233", "Calculus of Functions of Several Variables", "Partial derivatives."),
    ("MATH 521", "Advanced Calculus I", "Proofs."),
    ("PSYC .026A", "INTRO PSYCHOLOGY", "Transfer credit."),
    ("PSYC 101", "General Psychology", "A survey."),
    ("PSYC 210", "Statistical Principles of Psychological Research", "Tests."),
    ("STOR 155", "Introduction to Data Models", "Elementary statistics."),
    ("BIOS 600", "Principles of Statistical Inference", "For health sciences."),
    ("WGST 101", "Women's Lives", "100% discussion."),
]


@pytest.fixture()
def find(tmp_path):
    factory = make_session_factory(test_engine(f"{tmp_path}/search.db"))
    with factory() as s:
        school = School(slug="demo", name="Demo University", config={"search_nicknames": {"calculus 3": "calculus several variables"}})
        s.add(school); s.flush()
        ed = CatalogEdition(school_id=school.id, label="2026-27", status="published")
        s.add(ed); s.flush()
        for code, title, description in COURSES:
            subject, number = code.split()
            s.add(Course(edition_id=ed.id, code=code, subject=subject, number=number, title=title, description=description, credits_min=3, credits_max=3,
                         attributes={"demo.area": ["LAB"]} if number.endswith("L") else {}, content_hash="x"))
        s.commit()
        eid = ed.id
    client = TestClient(create_app(factory))

    def run(q=None, **params):
        r = client.get(f"/editions/{eid}/courses", params={"limit": 100, **({} if q is None else {"q": q}), **params})
        assert r.status_code == 200, r.text
        run.total = r.json()["total"]
        return [x["code"] for x in r.json()["items"]]
    return run


def test_title_matches_come_before_description_matches(find):
    # its own department first (a placeholder number after the real ones), then other departments' titles, then a course that only mentions it
    assert find("psychology") == ["PSYC 101", "PSYC .026A", "EDUC 408", "ASIA 69"] == find("psych") == find("PSYCHOLOGY ")


@pytest.mark.parametrize("q", ["calculus 1", "calc 1", "calculus I", "Calc i", "1 calculus"])
def test_calculus_one(find, q):
    assert find(q) == ["MATH 231", "MATH 231L", "MATH 521"]


def test_numerals_and_nicknames(find):
    assert find("calc 2") == ["MATH 232"] == find("calculus II")
    assert find("orgo") == ["CHEM 261", "CHEM 262", "CHEM 262L", "CHEM 251"] == find("ochem") == find("o chem") == find("O-Chem")   # inside "Inorganic" counts, but last
    assert find("orgo 2") == ["CHEM 262"]
    assert find("organic chemistry")[:3] == ["CHEM 261", "CHEM 262", "CHEM 262L"]
    assert find("stats") == ["PSYC 210", "BIOS 600", "STOR 155"]                              # titles by level, then descriptions; never "state"
    assert find("world war 2") == ["HIST 373"] == find("World War II")


def test_calc_means_calculus(find):
    got = find("calc")
    assert got[0] == "MATH 231" and got[-1] == "MATH 130" and "GEOL 707" not in got


def test_nicknames_from_the_school_pack(find):
    assert find("calc 3") == ["MATH 233"] == find("Calculus III")


def test_codes(find):
    for q in ("chem262", "CHEM 262", "chem-262", " Chem  262 "):
        assert find(q) == ["CHEM 262", "CHEM 262L"], q
    for q in ("COMP-550", "comp550", "comp 550"):
        assert find(q) == ["COMP 550", "COMP 651"], q                                          # then the course that mentions it, but not BUSI 550
    assert find("chem26") == ["CHEM 261", "CHEM 262", "CHEM 262L"]
    assert find("ma")[:5] == ["MATH 130", "MATH 231", "MATH 231L", "MATH 232", "MATH 233"]    # a code prefix stays in code order
    assert find("bio") == ["BIOS 600"] and find("psyc")[:3] == ["PSYC .026A", "PSYC 101", "PSYC 210"]
    assert find("101") == ["CHEM 101", "PSYC 101", "WGST 101"]


def test_a_department_name_with_a_number(find):
    assert find("psych 101") == ["PSYC 101"] and find("english 105") == ["ENGL 105"]


def test_words_match_in_any_order_and_filler_is_ignored(find):
    assert find("analysis of algorithms") == ["COMP 550"] == find("algorithms & analysis")
    assert find("intro to programming") == ["COMP 110"] and find("introduction to psychology") == ["PSYC .026A"]
    assert find("psychology carbon") == []


def test_blank_and_odd_input(find):
    everything = sorted(c for c, _t, _d in COURSES)
    assert find() == everything == find("") == find("   ")
    assert find("%") == [] and find("_") == [] and find("(") == [] and find("!!!") == []
    assert find("c++ (") is not None and find("women's lives") == ["WGST 101"] and find("the") is not None
    assert find("x" * 3000) == [] and find("word " * 500) == []


def test_filters_paging_and_totals_still_apply(find):
    full = find("calculus")
    assert find.total == len(full) == 6
    pages = [find("calculus", limit=2, offset=o) for o in (0, 2, 4, 6)]
    assert sum(pages, []) == full and find.total == 6
    assert find("orgo", attr="LAB") == ["CHEM 262L"] and find.total == 1
    assert find("calculus", level=5) == ["MATH 521"] and find("calculus", level_min=5) == ["MATH 521"]
    assert find("psychology", subject=["educ", "asia"]) == ["EDUC 408", "ASIA 69"]


def test_pack_nicknames_are_written_the_way_search_reads_them():
    """A key with an unexpanded nickname, a roman numeral or a filler word would never match."""
    for cfg in all_schools():
        for key in cfg.search_nicknames:
            assert search_words(key) == key.split(), (cfg.slug, key)
        assert cfg.snapshot()["search_nicknames"] == cfg.search_nicknames
