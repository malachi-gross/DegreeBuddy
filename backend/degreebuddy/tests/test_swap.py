"""Swap engine: replacements are proposed from the pools and "one of" groups the dropped course counted toward, and checked with the real audit."""
import pytest
pytest.importorskip("ortools")
from degreebuddy.offerings import compute_pattern
from degreebuddy.planner.swap import find_swaps
from degreebuddy.tests.test_planner import C, cat_of, sec, sel, student

CODES = ["AAA 100", "AAA 200", "AAA 300", "BBB 100", "BBB 200", "BBB 300", "CCC 100", "CCC 200", "DDD 100"]
REQS = {"AAA 300": {"root": C("AAA 200")}, "BBB 300": {"root": C("BBB 200")}}


def plan(*pairs): return student(*[(c, t, "planned", None) for c, t in pairs])
def codes(res): return [s.code for s in res.swaps]


def test_a_course_in_a_pick_pool_can_be_replaced_by_another_pool_member():
    prog = {"p": {"sections": [sec("Pick two", sel([{"codes": ["BBB 100", "CCC 100", "CCC 200"]}], min_courses=2))]}}
    cat = cat_of(CODES, REQS, prog)
    res = find_swaps(cat, plan(("BBB 100", 0), ("CCC 100", 1)), ["p"], "BBB 100")
    assert res.needed and codes(res) == ["CCC 200"]                  # CCC 100 is already in the plan
    s = res.swaps[0]
    assert (s.certainty, s.term, s.credit_delta) == ("sure", 0, 0.0)


def test_a_required_course_has_no_replacement_and_says_so():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("BBB 100")]})]}}
    res = find_swaps(cat_of(CODES, REQS, prog), plan(("AAA 100", 0), ("BBB 100", 1)), ["p"], "AAA 100")
    assert res.needed and res.swaps == [] and "advisor" in res.message


def test_a_course_no_requirement_uses_can_just_be_dropped():
    prog = {"p": {"sections": [sec("Core", C("AAA 100"))]}}
    res = find_swaps(cat_of(CODES, REQS, prog), plan(("AAA 100", 0), ("DDD 100", 1)), ["p"], "DDD 100")
    assert res.needed is False and "without a replacement" in res.message


def test_a_replacement_that_would_miss_a_prerequisite_is_blocked_with_the_reason():
    prog = {"p": {"sections": [sec("Pick", sel([{"codes": ["AAA 100", "AAA 300"]}], min_courses=1))]}}
    cat = cat_of(CODES, REQS, prog)
    res = find_swaps(cat, plan(("AAA 100", 0)), ["p"], "AAA 100")        # AAA 300 needs AAA 200, which is not in the plan
    assert res.swaps == [] or all(s.code != "AAA 300" for s in res.swaps)
    assert any(b["code"] == "AAA 300" and b["reasons"] for b in res.blocked)


def test_a_one_of_group_offers_its_other_options():
    prog = {"p": {"sections": [sec("Pick", {"type": "any_of", "children": [C("BBB 100"), C("CCC 100"), C("DDD 100")]})]}}
    res = find_swaps(cat_of(CODES, REQS, prog), plan(("BBB 100", 0)), ["p"], "BBB 100")
    assert sorted(codes(res)) == ["CCC 100", "DDD 100"]


def test_every_swap_offered_really_leaves_the_audit_no_worse():
    from degreebuddy.engine import Enrollment, StudentRecord, audit_programs
    prog = {"p": {"sections": [
        sec("A", sel([{"codes": ["BBB 100", "CCC 100", "CCC 200"]}], min_courses=1)),
        sec("B", sel([{"codes": ["CCC 200", "DDD 100"]}], min_courses=1))]}}
    cat = cat_of(CODES, REQS, prog)
    st = plan(("BBB 100", 0), ("CCC 200", 1))
    base, _ = audit_programs(cat, st, ["p"])
    res = find_swaps(cat, st, ["p"], "CCC 200")
    assert res.needed                       # B needs CCC 200 or DDD 100; A is covered by BBB 100
    assert codes(res) == ["DDD 100"]        # CCC 100 would leave B unmet, so it is blocked, not offered
    assert any(b["code"] == "CCC 100" for b in res.blocked)
    for sw in res.swaps:
        trial = StudentRecord([e for e in st.enrollments if e.code != "CCC 200"] + [Enrollment(sw.code, sw.term, "planned")], st.profile)
        after, _ = audit_programs(cat, trial, ["p"])
        assert after[0].percent >= base[0].percent - 0.05


def test_history_rules_out_a_course_that_has_not_run():
    prog = {"p": {"sections": [sec("Pick two", sel([{"codes": ["BBB 100", "CCC 100", "CCC 200", "DDD 100"]}], min_courses=2))]}}
    cat = cat_of(CODES, REQS, prog)
    covered = [f"{y}-{s}" for y in range(2021, 2027) for s in ("fall", "spring")][1:-1]
    cat.offerings = {"CCC 200": compute_pattern("CCC 200", set(), covered), "DDD 100": compute_pattern("DDD 100", set(covered), covered),
                     "CCC 100": compute_pattern("CCC 100", {t for t in covered if t.endswith("fall")}, covered)}
    res = find_swaps(cat, plan(("BBB 100", 0), ("DDD 100", 1)), ["p"], "BBB 100", term_key="2027-spring")
    assert codes(res) == []                                           # CCC 200 never runs, CCC 100 is fall-only and the term is spring
    why = {b["code"]: b["reasons"][0] for b in res.blocked}
    assert "no sections" in why["CCC 200"] and "only run in the fall" in why["CCC 100"]
    res = find_swaps(cat, plan(("BBB 100", 0), ("DDD 100", 1)), ["p"], "BBB 100", term_key="2026-fall")
    assert codes(res) == ["CCC 100"]


def test_a_course_that_is_not_planned_is_an_error():
    prog = {"p": {"sections": [sec("Core", C("AAA 100"))]}}
    with pytest.raises(ValueError):
        find_swaps(cat_of(CODES, REQS, prog), plan(("AAA 100", 0)), ["p"], "BBB 100")
    done = student(("AAA 100", 0, "completed", "A"))
    with pytest.raises(ValueError):
        find_swaps(cat_of(CODES, REQS, prog), done, ["p"], "AAA 100")          # a finished course is not swapped


def test_nothing_is_changed_in_the_students_record():
    prog = {"p": {"sections": [sec("Pick", sel([{"codes": ["BBB 100", "CCC 100"]}], min_courses=1))]}}
    st = plan(("BBB 100", 0))
    find_swaps(cat_of(CODES, REQS, prog), st, ["p"], "BBB 100")
    assert [(e.code, e.term) for e in st.enrollments] == [("BBB 100", 0)]


def test_flexibility_labels_follow_the_cost_of_waiting_not_the_number_of_replacements():
    from degreebuddy.planner.swap import flexibility
    prog = {"p": {"sections": [
        sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 200"), C("AAA 300"), C("BBB 200"), C("CCC 100")]}),
        sec("Pick", {"type": "any_of", "children": [C("BBB 100"), C("CCC 200"), C("DDD 100")]})]}}
    cat = cat_of(CODES, REQS, prog)
    st = plan(("AAA 100", 0), ("BBB 100", 0), ("AAA 200", 3), ("AAA 300", 4), ("CCC 100", 4))
    first = {r["code"]: r for r in flexibility(cat, st, ["p"], 0)}
    assert first["AAA 100"]["label"] == "flexible" and first["AAA 100"]["options"] == 0      # nothing can stand in, and that alone is not critical
    assert first["BBB 100"]["label"] == "flexible" and first["BBB 100"]["sure"] == 2          # CCC 200 and DDD 100
    second = flexibility(cat, st, ["p"], 3)
    assert [(r["code"], r["label"]) for r in second] == [("AAA 200", "critical")] and second[0]["wait"]["graduation"]["delayed"]
    assert flexibility(cat, st, ["p"], 6) == []


def test_a_course_nothing_needs_gets_no_look_alike_replacements():
    # a pool that matches the dropped course exists, but the plan does not rely on it: say so and offer nothing to replace it with
    prog = {"p": {"sections": [sec("Core", C("AAA 100")), sec("Pick", sel([{"codes": ["BBB 100", "CCC 100", "CCC 200"]}], min_courses=1))]}}
    cat = cat_of(CODES, REQS, prog)
    res = find_swaps(cat, plan(("AAA 100", 0), ("BBB 100", 0), ("CCC 100", 0)), ["p"], "CCC 100")        # BBB 100 already fills the pick
    assert res.needed is False and res.swaps == [] and "without a replacement" in res.message


def test_a_replacement_must_count_where_the_dropped_course_counts():
    # both sections are in the same program section; only a course that fills the *same* requirement may replace it
    prog = {"p": {"sections": [sec("Foundations", {"type": "all_of", "children": [C("AAA 100"), sel([{"codes": ["BBB 100", "CCC 100"]}], min_courses=1)]})]}}
    cat = cat_of(CODES, REQS, prog)
    res = find_swaps(cat, plan(("AAA 100", 0), ("BBB 100", 0)), ["p"], "AAA 100")
    assert res.swaps == []                                                       # CCC 100 counts for the pick, never for AAA 100
    assert res.needed and "advisor" in res.message


def test_a_course_nobody_can_register_for_is_not_offered():
    from dataclasses import replace
    prog = {"p": {"sections": [sec("Pick", sel([{"codes": ["BBB 100", "CCC 100", "CCC 200", "DDD 100"]}], min_courses=1))]}}
    cat = cat_of(CODES, REQS, prog)
    for c, kind in (("CCC 100", "exam"), ("CCC 200", "permission")):
        cat.courses[c] = replace(cat.courses[c], restriction=(kind, "as the catalog says"))
    res = find_swaps(cat, plan(("BBB 100", 0)), ["p"], "BBB 100")
    assert codes(res) == ["DDD 100"] and {b["code"]: b["reasons"] for b in res.blocked}["CCC 100"] == ["it is credit for an exam score, not a course you can register for"]
