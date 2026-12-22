import json
import pytest
from degreebuddy.core.adapter import CourseSource
from degreebuddy.core.model import SectionRow
from degreebuddy.db.models import School, Section, SeatReading, SourceRun, Term, OfferingPatternRow
from degreebuddy.db.session import make_session_factory
from degreebuddy.offerings.store import announced_terms, compute_patterns, ingest_source, load_patterns, recompute_patterns, store_term
from degreebuddy.tests.dbutil import test_engine
from degreebuddy.tools.load_offerings import load_file

TERMS = [f"{y}-{s}" for y in range(2021, 2027) for s in ("fall", "spring")][1:-1]      # 2021-spring .. 2026-fall? keep: spring21..spring26
TERMS = ["2021-fall", "2022-spring", "2022-fall", "2023-spring", "2023-fall", "2024-spring", "2024-fall", "2025-spring", "2025-fall", "2026-spring"]


@pytest.fixture()
def db(tmp_path):
    f = make_session_factory(test_engine(f"{tmp_path}/off.db"))
    with f() as s:
        sc = School(slug="demo", name="Demo U", config={})
        s.add(sc); s.commit()
        yield s, sc


def row(code, n="001", **kw):
    return SectionRow(course_code=code, section_number=n, **kw)


def fill(s, sc):
    for t in TERMS:
        rows = [row("COMP 110"), row("COMP 110", "002"), row("MATH 100")]
        if t == "2026-spring":
            rows.append(row("COMP 423"))
        store_term(s, sc, t, rows, source="test")
    s.commit()


def test_patterns_match_the_section_5_cases(db):
    s, sc = db
    fill(s, sc)
    recompute_patterns(s, sc, known_codes={"COMP 110", "COMP 423", "COMP 487", "MATH 100"})
    s.commit()
    pats = load_patterns(s, sc.id)
    assert pats["COMP 110"].label == "every-term" and pats["COMP 110"].fall_count == 5      # two sections in a term still count once
    assert pats["COMP 423"].label == "new" and pats["COMP 423"].first_seen == "2026-spring"
    assert pats["COMP 487"].label == "no-recent-record"                                        # in the catalog, never in a schedule
    assert s.query(OfferingPatternRow).count() == 4


def test_cross_listed_sections_count_under_every_code(db):
    s, sc = db
    for t in TERMS:
        store_term(s, sc, t, [row("STOR 155", cross_listed=["DATA 155"])], source="test")
    pats = compute_patterns(s, sc)
    assert pats["STOR 155"].label == pats["DATA 155"].label == "every-term"


def test_partial_and_empty_terms_are_not_evidence(db):
    s, sc = db
    fill(s, sc)
    store_term(s, sc, "2026-fall", [row("COMP 110")], source="test", complete=False)         # half a schedule
    store_term(s, sc, "2027-spring", [], source="test")                                      # a failed read looks like this
    assert {t.code: t.complete for t in s.query(Term)}["2026-fall"] is False
    assert {t.code: t.complete for t in s.query(Term)}["2027-spring"] is False
    assert "2026-fall" not in compute_patterns(s, sc)["COMP 110"].terms


def test_storing_a_term_again_replaces_it_and_keeps_unknown_seats_null(db):
    s, sc = db
    store_term(s, sc, "2025-fall", [row("A 1", available=0, total=30), row("B 1", available=None, total=None), row("C 1", available=None, total=40)], source="t")
    store_term(s, sc, "2025-fall", [row("A 1", available=None, total=30), row("A 1"), row("D 1")], source="t")      # repeated row ignored
    s.commit()
    assert sorted(x.course_code for x in s.query(Section)) == ["A 1", "D 1"]
    r = s.query(SeatReading).one()
    assert (r.available, r.total) == (None, 30)                 # unknown is not zero
    assert s.query(SourceRun).count() == 2


def test_announced_terms_beat_history_and_do_not_pollute_it(db):
    s, sc = db
    fill(s, sc)
    store_term(s, sc, "2026-fall", [row("COMP 423")], source="t", kind="announced")
    s.commit()
    assert announced_terms(s, sc.id) == {"COMP 423": {"2026-fall"}}
    assert compute_patterns(s, sc)["COMP 423"].fall_count == 0          # an announced term is not history


class Flaky(CourseSource):
    school_id = "demo"
    def terms(self): return ["2025-fall", "2026-spring"]
    def fetch_sections(self, term):
        if term == "2026-spring":
            raise RuntimeError("source answered with another term")
        return [row("COMP 110")]


def test_a_failing_term_is_recorded_and_does_not_stop_the_others(db):
    s, sc = db
    assert ingest_source(s, sc, Flaky()) == {"2025-fall": 1, "2026-spring": -1}
    s.commit()
    runs = {r.term_code: r.status for r in s.query(SourceRun)}
    assert runs == {"2025-fall": "ok", "2026-spring": "failed"}
    assert s.query(Term).filter_by(code="2026-spring").count() == 0


def test_bad_inputs_are_refused(db):
    s, sc = db
    with pytest.raises(ValueError):
        store_term(s, sc, "fall-2025", [], source="t")
    with pytest.raises(ValueError):
        store_term(s, sc, "2025-fall", [], source="t", kind="maybe")


def test_load_file(db, tmp_path):
    s, sc = db
    p = tmp_path / "sections.json"
    p.write_text(json.dumps({t: [{"course_code": "COMP 110", "section_number": "001", "meetings": [{"days": [0, 2], "start": "09:00", "end": "09:50"}]}] for t in TERMS}))
    assert load_file(s, sc, p) == {t: 1 for t in TERMS}
    assert load_patterns(s, sc.id)["COMP 110"].label == "every-term"
    assert s.query(Section).first().meetings[0]["start"] == "09:00"


def test_load_data_mixes_past_and_announced_terms(db):
    from degreebuddy.tools.load_offerings import load_data
    s, sc = db
    data = {"terms": {t: [{"course_code": "COMP 110", "section_number": "001"}] for t in TERMS + ["2026-fall"]}, "announced": ["2026-fall"]}
    assert len(load_data(s, sc, data)) == 11
    assert {t.code: t.kind for t in s.query(Term)}["2026-fall"] == "announced" and {t.code: t.kind for t in s.query(Term)}["2025-fall"] == "past"
    assert announced_terms(s, sc.id) == {"COMP 110": {"2026-fall"}}


def test_read_history_keeps_the_terms_it_could_read_and_reports_the_rest():
    from degreebuddy.tools.read_history import read
    class Src(CourseSource):
        school_id = "x"
        def terms(self): return ["2025-fall", "2026-spring", "2027-spring"]
        def fetch_sections(self, term):
            if term == "2026-spring": raise RuntimeError("503")
            return [row("COMP 110")]
        def is_announced(self, t): return t == "2027-spring"
    data, announced, errors = read(Src(), None, progress=lambda *_: None)
    assert sorted(data) == ["2025-fall", "2027-spring"] and announced == ["2027-spring"] and list(errors) == ["2026-spring"]
