"""Taking a course later: which courses have to move, and whether graduation slips. Terms from a fall 2026 start: 0 fall, 1 spring, 2 summer, 3 fall, 4 spring, 5 summer, 6 fall, 7 spring."""
import pytest
pytest.importorskip("ortools")
from degreebuddy.engine import Enrollment, StudentRecord, validate_plan
from degreebuddy.engine.student import Override
from degreebuddy.offerings import compute_pattern
from degreebuddy.planner.registration import build_items
from degreebuddy.planner.swap import find_swaps, flexibility
from degreebuddy.tests.test_planner import C, cat_of, sec, student

FILL = [f"FIL {n}" for n in range(100, 130)]
CODES = ["CHEM 101", "CHEM 261", "CHEM 262", "CHEM 262L", "CHEM 430", "ART 100", *FILL]
REQS = {"CHEM 261": {"root": C("CHEM 101")}, "CHEM 262": {"root": C("CHEM 261")}, "CHEM 262L": {"root": C("CHEM 262", timing="concurrent_ok")}, "CHEM 430": {"root": C("CHEM 262")}}
COVERED = [f"{y}-{s}" for y in range(2021, 2027) for s in ("fall", "spring")][1:-1]


def core(*codes): return {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C(c) for c in codes]})]}}
def plan(*pairs): return student(*[(c, t, "planned", None) for c, t in pairs])
def fill(term, n, start): return [(c, term) for c in FILL[start:start + n]]
def runs(code, season=None): return compute_pattern(code, {t for t in COVERED if season is None or t.endswith(season)}, COVERED)


def wait_of(cat, st, code, **kw):
    w = find_swaps(cat, st, ["p"], code, **kw).wait
    if w is not None:                                       # whatever is proposed must be a valid plan
        to = {m.code: m.to_term for m in w.moves} | {w.code: w.to_term}
        after = StudentRecord([Enrollment(e.code, to.get(e.code, e.term), e.status) for e in st.enrollments], st.profile, st.terms)
        before = {i.message for i in validate_plan(cat, st) if i.severity == "error" or i.kind == "credit_load" and i.severity == "warning"}
        assert not [i.message for i in validate_plan(cat, after) if (i.severity == "error" or i.kind == "credit_load" and i.severity == "warning") and i.message not in before]
    return w


def moved(w): return {m.code: (m.from_term, m.to_term) for m in w.moves}


def test_a_harmless_wait_moves_nothing_else():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261", "ART 100"))
    cat.offerings = {"CHEM 261": runs("CHEM 261")}
    st = plan(("CHEM 101", 0), ("CHEM 261", 1), ("ART 100", 7))
    res = find_swaps(cat, st, ["p"], "CHEM 261", term_key="2027-spring")
    w = wait_of(cat, st, "CHEM 261", term_key="2027-spring")
    assert res.swaps == [] and "take it later" in res.message                 # no replacement, but no dead end
    assert (w.to_term, w.to_label, w.label, w.moves, w.reasons) == (3, "Fall 2027", "flexible", [], [])      # the summer is skipped
    assert w.graduation["delayed"] is False


def test_a_wait_that_shifts_dependents_moves_them_in_order():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261", "CHEM 262", "CHEM 262L", "CHEM 430", "ART 100"))
    st = plan(("CHEM 101", 0), ("CHEM 261", 1), ("CHEM 262", 3), ("CHEM 262L", 3), ("CHEM 430", 4), ("ART 100", 7))
    w = wait_of(cat, st, "CHEM 261")
    assert (w.to_term, w.label) == (3, "watch") and not w.graduation["delayed"]
    assert moved(w) == {"CHEM 262": (3, 4), "CHEM 262L": (3, 4), "CHEM 430": (4, 6)}            # the lab may share its lecture's term


def test_a_wait_that_delays_graduation_says_by_how_much():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261", "CHEM 262", "CHEM 430"))
    st = plan(("CHEM 101", 0), ("CHEM 261", 1), ("CHEM 262", 3), ("CHEM 430", 4))
    w = wait_of(cat, st, "CHEM 261")
    assert w.label == "critical" and w.graduation == {"delayed": True, "terms": 1, "from_label": "Spring 2028", "to_label": "Fall 2028", "assumed": False}
    assert moved(w) == {"CHEM 262": (3, 4), "CHEM 430": (4, 6)}


def test_dependents_wait_for_their_own_season():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261", "CHEM 262", "ART 100"))
    cat.offerings = {"CHEM 261": runs("CHEM 261"), "CHEM 262": runs("CHEM 262", "fall")}
    st = plan(("CHEM 101", 0), ("CHEM 261", 1), ("CHEM 262", 3), ("ART 100", 7))
    assert moved(wait_of(cat, st, "CHEM 261")) == {"CHEM 262": (3, 6)}
    cat.offerings["CHEM 261"] = runs("CHEM 261", "spring")
    w = wait_of(cat, st, "CHEM 261")
    assert w.to_term == 4 and moved(w) == {"CHEM 262": (3, 6)}


def test_a_corequisite_in_the_same_term_moves_along():
    reqs = {**REQS, "ART 100": {"root": C("CHEM 101", timing="concurrent_ok")}}
    cat = cat_of(CODES, reqs, core("CHEM 101", "ART 100", "FIL 100"))
    w = wait_of(cat, plan(("CHEM 101", 0), ("ART 100", 0), ("FIL 100", 7)), "CHEM 101")
    assert w.label == "watch" and moved(w) == {"ART 100": (0, 1)}


def test_a_full_term_is_not_overfilled():
    cat = cat_of(CODES, {}, core("ART 100", *FILL[:12]))
    # the spring is full (18), so the course goes to the fall after it without disturbing anything
    st = plan(("ART 100", 0), *fill(1, 6, 0), *fill(3, 5, 6))
    w = wait_of(cat, st, "ART 100")
    assert (w.to_term, w.label) == (3, "flexible")
    # full everywhere: a course trades places instead of pushing graduation back
    st = plan(("ART 100", 0), *fill(1, 6, 0), *fill(3, 6, 6))
    w = wait_of(cat, st, "ART 100")
    assert (w.to_term, w.label) == (1, "watch") and moved(w) == {"FIL 100": (1, 0)}


def test_the_option_is_there_even_when_no_later_term_is_likely():
    cat = cat_of(CODES, {}, core("ART 100", "FIL 100"))
    cat.offerings = {"ART 100": compute_pattern("ART 100", set(), COVERED)}
    w = wait_of(cat, plan(("ART 100", 0), ("FIL 100", 4)), "ART 100")
    assert w.to_term == 1 and "no later term" in w.reasons[0]
    w = wait_of(cat, plan(("ART 100", 40)), "ART 100")                         # the last term the API accepts
    assert w is not None and w.label == "critical"


def test_an_unfinished_plan_is_measured_against_eight_terms():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261"), degree_credits=120)
    w = wait_of(cat, plan(("CHEM 101", 0), ("CHEM 261", 1)), "CHEM 261")
    assert w.label == "flexible" and w.graduation["assumed"] and w.graduation["from_label"] == "Spring 2030"
    st = plan(("CHEM 101", 0), ("CHEM 261", 1))
    st.unassigned_credits = 114                                                # reaches the degree's credits: the plan's own end counts
    assert wait_of(cat, st, "CHEM 261").label == "critical"


def test_finished_and_in_progress_courses_never_move():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261", "CHEM 262", "ART 100"))
    st = student(("CHEM 101", 0, "completed", "A"), ("CHEM 261", 1, "planned", None), ("FIL 100", 1, "in_progress", None), ("CHEM 262", 3, "planned", None), ("ART 100", 7, "planned", None))
    assert moved(wait_of(cat, st, "CHEM 261")) == {"CHEM 262": (3, 4)}
    assert [e.term for e in st.enrollments] == [0, 1, 1, 3, 7]                 # the student's record is untouched


def test_an_overridden_prerequisite_does_not_move_the_course():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261", "CHEM 262", "ART 100"))
    st = plan(("CHEM 101", 0), ("CHEM 261", 1), ("CHEM 262", 3), ("ART 100", 7))
    st.enrollments[2].override = Override(dismissed=True)
    assert find_swaps(cat, st, ["p"], "CHEM 261").wait.moves == []


def test_a_course_with_another_way_in_by_permission_still_follows():
    reqs = {**REQS, "CHEM 262": {"root": {"type": "any_of", "children": [C("CHEM 261"), {"type": "condition", "kind": "permission", "text": "Permission of instructor"}]}}}
    cat = cat_of(CODES, reqs, core("CHEM 101", "CHEM 261", "CHEM 262", "ART 100"))
    st = plan(("CHEM 101", 0), ("CHEM 261", 1), ("CHEM 262", 3), ("ART 100", 7))
    assert moved(find_swaps(cat, st, ["p"], "CHEM 261").wait) == {"CHEM 262": (3, 4)}


def test_a_prerequisite_no_requirement_names_is_still_needed():
    cat = cat_of(CODES, REQS, core("CHEM 261", "ART 100"))
    res = find_swaps(cat, plan(("CHEM 101", 0), ("CHEM 261", 1), ("ART 100", 7)), ["p"], "CHEM 101")
    assert res.needed and "without a replacement" not in res.message and res.wait.label == "watch"
    spare = flexibility(cat, plan(("CHEM 101", 0), ("CHEM 261", 1), ("FIL 100", 7)), ["p"], 7)
    assert spare[0]["label"] == "flexible" and not spare[0]["needed"] and spare[0]["wait"]["graduation"]["delayed"]      # just drop it


def test_registration_reasons_say_what_missing_the_course_costs():
    cat = cat_of(CODES, REQS, core("CHEM 101", "CHEM 261", "CHEM 262", "ART 100"))
    items = build_items(cat, plan(("CHEM 101", 0), ("ART 100", 0), ("CHEM 261", 1), ("CHEM 262", 3)), ["p"], 0)
    assert [(i["code"], i["label"]) for i in items] == [("CHEM 101", "critical"), ("ART 100", "flexible")]
    assert items[0]["reason"] == "Missing it moves graduation from Fall 2027 to Spring 2028. No replacement course found. CHEM 261 needs it first."
    assert items[1]["reason"].startswith("It can wait until Spring 2027 without moving anything else")
