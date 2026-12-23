import pytest
pytest.importorskip("ortools")
from degreebuddy.core.rules import Requisites, ProgramRequirements
from degreebuddy.engine import CatalogView, EngineConfig, Enrollment, StudentProfile, StudentRecord, Status, audit_program, validate_plan
from degreebuddy.engine.catalog import CourseInfo, ProgramInfo
from degreebuddy.planner import PlanOptions, generate_plan


def course(code, cr=3.0, title=None, attrs=None):
    s, n = code.split()
    return CourseInfo(code, s, n, title=title or code, credits_min=cr, credits_max=cr, attributes=attrs or {})


def cat_of(codes, reqs, programs, degree_credits=None):
    return CatalogView({c: course(c) for c in codes}, {k: Requisites.model_validate(v) for k, v in reqs.items()},
                       {k: ProgramInfo(k, k, "major", ProgramRequirements.model_validate(v)) for k, v in programs.items()},
                       cfg=EngineConfig(degree_credits=degree_credits))


def C(code, **kw): return {"type": "course", "code": code, **kw}
def sel(inc, **kw): return {"type": "select", "pool": {"include": inc}, **kw}
def sec(name, root, **kw): return {"name": name, "root": root, **kw}
def student(*enr, cohort="2026-fall"): return StudentRecord([Enrollment(*e) for e in enr], StudentProfile(cohort=cohort))


CODES = ["AAA 100", "AAA 200", "AAA 300", "AAA 400", "BBB 100", "BBB 200", "CCC 100"]
REQS = {"AAA 200": {"root": C("AAA 100")}, "AAA 300": {"root": C("AAA 200")}, "AAA 400": {"root": C("AAA 300")}}
PROG = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 400")]})]}}


def term_of(res, code): return next(i.term for i in res.items if i.code == code)


def test_prerequisite_chain_forces_distinct_ordered_terms():
    res = generate_plan(cat_of(CODES, REQS, PROG), student(), ["p"])
    assert res.status in ("ok", "verified_with_gaps"), res.message
    t = [term_of(res, c) for c in ("AAA 100", "AAA 200", "AAA 300", "AAA 400")]
    assert t == sorted(t) and len(set(t)) == 4                # strictly increasing: each needs the previous one first


def test_respects_completed_courses_and_picks_cheapest_route():
    res = generate_plan(cat_of(CODES, REQS, PROG), student(("AAA 100", 0, "completed", "A"), ("AAA 200", 1, "completed", "A")), ["p"])
    assert {i.code for i in res.items} == {"AAA 300", "AAA 400"}


def test_any_of_picks_one_option_and_select_counts():
    prog = {"p": {"sections": [sec("Pick", {"type": "any_of", "children": [C("BBB 100"), C("CCC 100")]}), sec("Many", sel([{"subjects": ["AAA"]}], min_courses=2))]}}
    res = generate_plan(cat_of(CODES, REQS, prog), student(), ["p"])
    codes = [i.code for i in res.items]
    assert sum(c in ("BBB 100", "CCC 100") for c in codes) == 1       # exactly one option, not both
    assert sum(c.startswith("AAA") for c in codes) >= 2
    assert res.status in ("ok", "verified_with_gaps")


def test_credit_limit_and_free_electives_fill_to_degree_total():
    cat = cat_of(CODES, REQS, PROG, degree_credits=30)
    res = generate_plan(cat, student(), ["p"], PlanOptions(load="balanced"))
    total = sum(i.credits for i in res.items)
    assert total >= 30 and any(i.kind == "free_elective" for i in res.items)
    for t in {i.term for i in res.items}:
        assert sum(i.credits for i in res.items if i.term == t) <= 18


def test_spring_start_and_summers():
    res = generate_plan(cat_of(CODES, REQS, PROG, degree_credits=36), student(cohort="2026-spring"), ["p"], PlanOptions(summers="use"))
    assert res.status in ("ok", "verified_with_gaps")
    assert min(i.term for i in res.items) == 0                 # a degree total means a real first term in the entry term (spring)
    no = generate_plan(cat_of(CODES, REQS, PROG), student(cohort="2026-spring"), ["p"], PlanOptions(summers="no", regular_terms=4))
    assert no.status in ("ok", "verified_with_gaps")
    # a 4-course chain cannot fit in 3 regular terms without summers
    tight = generate_plan(cat_of(CODES, REQS, PROG), student(), ["p"], PlanOptions(summers="no", regular_terms=3))
    assert tight.status == "infeasible"
    ok = generate_plan(cat_of(CODES, REQS, PROG), student(), ["p"], PlanOptions(summers="use", regular_terms=3))
    assert ok.status in ("ok", "verified_with_gaps")           # summers make it fit


def test_strict_sections_do_not_share_courses():
    prog = {"p": {"sections": [sec("One", sel([{"subjects": ["AAA"]}], min_courses=1), double_count="forbidden"),
                               sec("Two", sel([{"subjects": ["AAA"]}], min_courses=1), double_count="forbidden")]}}
    res = generate_plan(cat_of(CODES, REQS, prog), student(), ["p"])
    assert sum(i.code.startswith("AAA") for i in res.items) == 2


def test_missing_program_rules_and_bad_cohort():
    cat = cat_of(CODES, REQS, PROG)
    r = generate_plan(cat, student(), ["nope"])
    assert any("nope" in a for a in r.assumptions)
    assert generate_plan(cat, StudentRecord([], StudentProfile()), ["p"]).status == "error"


def test_verified_by_engine_not_by_solver():
    cat = cat_of(CODES, REQS, PROG)
    res = generate_plan(cat, student(), ["p"])
    rec = student(*[(i.code, i.term, "planned") for i in res.items if i.code])
    assert audit_program(cat, rec, "p").status == Status.SATISFIED
    assert not [i for i in validate_plan(cat, rec) if i.severity == "error"]


def test_sub_limit_maximum_is_respected():
    """'Three AAA courses, at most one numbered 199 or below': the engine does not credit the extra low-level courses,
    so the planner must not count them either (regression: it proposed three cheap 100-levels and failed verification)."""
    codes = ["AAA 101", "AAA 102", "AAA 103", "AAA 301", "AAA 302", "AAA 303"]
    sub = [{"where": [{"subjects": ["AAA"], "level_max": 199}], "max_courses": 1}]
    prog = {"p": {"sections": [sec("Core", sel([{"subjects": ["AAA"]}], min_courses=3, sub=sub))]}}
    res = generate_plan(cat_of(codes, {}, prog), student(), ["p"])
    assert res.status in ("ok", "verified_with_gaps"), res.message
    chosen = [i.code for i in res.items if i.code and i.code.startswith("AAA")]
    assert len([c for c in chosen if int(c.split()[1]) < 200]) <= 1 and len(chosen) >= 3


def test_sub_limit_minimum_slice_gets_candidates_even_when_low_levels_crowd_the_pool():
    """Regression (Economics B.A.): 'four 400-699 courses, at least one 500+' was infeasible because only the lowest-level
    courses of the pool were ever candidates."""
    codes = [f"AAA {n}" for n in range(401, 411)] + ["AAA 501"]
    sub = [{"where": [{"subjects": ["AAA"], "level_min": 500}], "min_courses": 1}]
    prog = {"p": {"sections": [sec("Core", sel([{"subjects": ["AAA"], "level_min": 400}], min_courses=2, sub=sub))]}}
    res = generate_plan(cat_of(codes, {}, prog), student(), ["p"], PlanOptions(max_candidates_per_pool=3))
    assert res.status in ("ok", "verified_with_gaps"), res.message
    assert "AAA 501" in {i.code for i in res.items}


def test_capped_slice_gets_candidates_from_outside_the_slice():
    """Regression (History minor): 'five HIST courses, at most two below 200' was infeasible because only 100-level courses were candidates."""
    codes = [f"AAA {n}" for n in range(101, 111)] + ["AAA 301", "AAA 302", "AAA 303"]
    sub = [{"where": [{"subjects": ["AAA"], "level_max": 199}], "max_courses": 2}]
    prog = {"p": {"sections": [sec("Core", sel([{"subjects": ["AAA"]}], min_courses=5, sub=sub))]}}
    res = generate_plan(cat_of(codes, {}, prog), student(), ["p"], PlanOptions(max_candidates_per_pool=4))
    assert res.status in ("ok", "verified_with_gaps"), res.message
    assert len([i for i in res.items if i.code in ("AAA 301", "AAA 302", "AAA 303")]) >= 3


def test_required_practicum_named_by_code_is_schedulable():
    """Regression (Neurodiagnostics B.S.): a program that requires 'XXX 493 Practicum' by code made the whole plan infeasible,
    because practicum titles are excluded as filler. Named courses are exempt."""
    cat = CatalogView({"AAA 100": course("AAA 100"), "AAA 493": course("AAA 493", title="Senior Practicum")}, {}, 
                      {"p": ProgramInfo("p", "p", "major", ProgramRequirements.model_validate({"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 493")]})]}))},
                      cfg=EngineConfig())
    res = generate_plan(cat, student(), ["p"])
    assert res.status in ("ok", "verified_with_gaps"), res.message
    assert "AAA 493" in {i.code for i in res.items}


def test_unschedulable_requirement_is_skipped_and_reported_not_fatal():
    """A required course that is not in the catalog (or is permission-only) used to make the whole plan infeasible.
    Now the rest is planned, the course is listed as skipped, and the real audit still shows it unmet."""
    cat = CatalogView({"AAA 100": course("AAA 100"), "AAA 200": course("AAA 200")}, {"AAA 200": Requisites.model_validate({"root": {"type": "all_of", "children": [C("AAA 100"), C("GHOST 101")]}})},
                      {"p": ProgramInfo("p", "p", "major", ProgramRequirements.model_validate({"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 200"), C("GHOST 999")]})]}))}, cfg=EngineConfig())
    res = generate_plan(cat, student(), ["p"])
    assert res.status == "verified_with_gaps", (res.status, res.message)
    assert {s["code"] for s in res.skipped} == {"GHOST 101", "GHOST 999"}
    codes = {i.code for i in res.items}
    assert {"AAA 100", "AAA 200"} <= codes                      # the schedulable part is still planned, with its real prerequisite
    audit = res.audits[0]
    assert audit["status"] != "satisfied"                       # the missing course is not silently counted as done


def test_deep_prerequisite_chain_is_fully_available():
    """Regression (Arabic / Spanish programs): a 5-course sequence needed the bottom course, which was beyond the 3-level closure."""
    chain = [f"LNG {n}" for n in (101, 102, 203, 204, 300)]
    reqs = {chain[i]: {"root": C(chain[i - 1])} for i in range(1, 5)}
    prog = {"p": {"sections": [sec("Core", C("LNG 300"))]}}
    res = generate_plan(cat_of(chain, reqs, prog), student(), ["p"])
    assert res.status in ("ok", "verified_with_gaps"), res.message
    assert [i.code for i in sorted(res.items, key=lambda i: i.term) if i.code] == chain


def test_program_stated_total_raises_the_credit_target():
    """Regression (Biomedical Engineering B.S.): the program states 124 hours; electives were only filled to the school default of 120."""
    prog = {"p": {"sections": [sec("Core", C("AAA 100"))], "constraints": [{"kind": "min_total_credits", "value": 33, "text": "The degree requires 33 hours."}]}}
    res = generate_plan(cat_of(CODES, REQS, prog, degree_credits=30), student(), ["p"])
    assert res.status in ("ok", "verified_with_gaps"), res.message
    assert sum(i.credits for i in res.items) >= 33


def test_repeatable_course_can_be_taken_in_several_terms_and_counts_each_time():
    """Regression (Music B.Mus. / Exercise Science): 'eight hours of ensemble' needs a 1-credit repeatable course taken 8 times."""
    ens = CourseInfo("ENS 100", "ENS", "100", title="Ensemble", credits_min=1.0, credits_max=1.0, repeatable=True)
    cat = CatalogView({"ENS 100": ens}, {}, {"p": ProgramInfo("p", "p", "major", ProgramRequirements.model_validate({"sections": [sec("Perf", sel([{"codes": ["ENS 100"]}], min_credits=4)) ]}))}, cfg=EngineConfig())
    res = generate_plan(cat, student(), ["p"])
    assert res.status in ("ok", "verified_with_gaps"), res.message
    terms = [i.term for i in res.items if i.code == "ENS 100"]
    assert len(terms) >= 4 and len(set(terms)) == len(terms)     # one per term, in four different terms


def test_course_order_constraint_is_respected_by_the_planner():
    """Regression (BEST minor): 'AAA 200 must come before AAA 300' was audited but never modelled, so plans failed verification."""
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 300"), C("AAA 200")]})],
                  "constraints": [{"kind": "course_order", "codes": ["AAA 200", "AAA 300"], "text": "200 before 300"}]}}
    res = generate_plan(cat_of(CODES, {}, prog), student(), ["p"])
    assert res.status in ("ok", "verified_with_gaps"), res.message
    assert term_of(res, "AAA 200") <= term_of(res, "AAA 300")


def cond(kind, text="x"): return {"type": "condition", "kind": kind, "text": text}


def test_conditions_a_student_can_meet_do_not_make_a_course_unschedulable():
    """'Junior standing' alone, or 'major or approval', must not block planning (NC State had many such courses);
    a bare permission requirement still cannot be scheduled and is reported."""
    reqs = {"AAA 200": {"root": cond("standing", "Junior standing")},
            "AAA 300": {"root": {"type": "all_of", "children": [C("AAA 100"), {"type": "any_of", "children": [cond("major"), cond("approval")]}]}},
            "AAA 400": {"root": cond("permission", "Permission of instructor")}}
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 200"), C("AAA 300"), C("AAA 400")]})]}}
    res = generate_plan(cat_of(CODES, reqs, prog), student(), ["p"])
    assert res.status == "verified_with_gaps", (res.status, res.message)
    assert {i.code for i in res.items} >= {"AAA 100", "AAA 200", "AAA 300"}
    assert {s["code"] for s in res.skipped} == {"AAA 400"}


def test_required_selection_with_no_schedulable_course_is_skipped_not_fatal():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), sel([{"codes": ["GHOST 440", "GHOST 442"]}], min_credits=3, label="Electives")]})]}}
    res = generate_plan(cat_of(CODES, {}, prog), student(), ["p"])
    assert res.status == "verified_with_gaps", (res.status, res.message)
    assert [s["code"] for s in res.skipped] == ["Electives"] and "AAA 100" in {i.code for i in res.items}


def test_course_cap_inside_a_credit_requirement_is_not_over_counted():
    """'13 credits from this list, at most two seminars': three 1-credit seminars must not all count toward the credits.
    The solver is not deterministic, so run it several times."""
    codes = ["AAA 100", "AAA 101", "AAA 102", "AAA 103", "AAA 104"]
    cat = CatalogView({c: course(c, cr=(3.0 if c == "AAA 100" else 1.0)) for c in codes}, {},
                      {"p": ProgramInfo("p", "p", "major", ProgramRequirements.model_validate({"sections": [sec("Core", sel([{"codes": codes}], min_credits=6, sub=[
                          {"where": [{"codes": ["AAA 102", "AAA 103", "AAA 104"]}], "max_courses": 2}]))]}))}, cfg=EngineConfig())
    for _ in range(12):
        res = generate_plan(cat, student(), ["p"])
        assert res.status == "ok" and res.audits[0]["status"] == "satisfied", (res.status, res.message)


def test_selection_the_catalog_cannot_fill_is_skipped_not_fatal():
    """'6 credits from this list' when only two 3-credit-short courses of the list exist (the rest are stale codes)."""
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), sel([{"codes": ["AAA 200", "GHOST 100", "GHOST 200"]}], min_credits=9, label="Nine hours")]})]}}
    res = generate_plan(cat_of(CODES, {}, prog), student(), ["p"])
    assert res.status == "verified_with_gaps", (res.status, res.message)
    assert [s["code"] for s in res.skipped] == ["Nine hours"]


def test_course_whose_only_other_route_is_permission_is_skipped_not_fatal():
    """'AAA 200 needs a course that is not in the catalog, or permission' leaves permission alone, which no plan can meet."""
    reqs = {"AAA 200": {"root": {"type": "any_of", "children": [C("GHOST 100"), {"type": "condition", "kind": "approval", "text": "departmental approval"}]}}}
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 200")]})]}}
    res = generate_plan(cat_of(CODES, reqs, prog), student(), ["p"])
    assert res.status == "verified_with_gaps", (res.status, res.message)
    assert [s["code"] for s in res.skipped] == ["AAA 200"]


def test_a_course_gated_only_by_the_schools_placement_is_planned():
    """NC State's ENG 101 asks only for "Placement via English Department guidelines": every student goes through it, so plan the course and say so."""
    gate = lambda text: {"AAA 200": {"root": {"type": "condition", "kind": "test_score", "text": text}}}
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 200")]})]}}
    res = generate_plan(cat_of(CODES, gate("Placement via English Department guidelines"), prog), student(), ["p"])
    assert "AAA 200" in {i.code for i in res.items} and not res.skipped, (res.status, res.message)
    assert any("Placement via English" in a for a in res.assumptions)
    # AP credit is something most students do not have, so such a course is still left out
    res = generate_plan(cat_of(CODES, gate("Advanced placement credit for Mathematics 21"), prog), student(), ["p"])
    assert [s["code"] for s in res.skipped] == ["AAA 200"]


def test_a_transfer_credit_limit_does_not_cap_the_whole_plan():
    """"No more than 6 hours of transfer credit" once capped every course in the plan at 6 credits (three NC State minors lost most of gen ed)."""
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("BBB 100"), C("CCC 100")]})],
                  "constraints": [{"kind": "credit_source", "limits": [{"where": [{"any_course": True}], "max_credits": 3}], "text": "No more than 3 hours of transfer credit"}]}}
    cat = cat_of(CODES, {}, prog)
    res = generate_plan(cat, student(), ["p"])
    assert res.status == "ok" or not res.skipped, (res.status, res.skipped)
    assert {i.code for i in res.items if i.code} == {"AAA 100", "BBB 100", "CCC 100"}
    limit = lambda *src: audit_program(cat, StudentRecord([Enrollment(c, -1, "completed", "A", source=s) for c, s in zip(("AAA 100", "BBB 100", "CCC 100"), src)],
                                                          StudentProfile(cohort="2026-fall")), "p").constraints[0]["status"]
    assert limit("resident", "resident", "resident") == "satisfied"
    assert limit("transfer", "resident", "resident") == "satisfied"
    assert limit("transfer", "transfer", "resident") == "unsatisfied"


def test_a_retired_subject_in_a_rule_means_its_replacements():
    """NC State's health rule says HES 100-199; the catalog now has HESF, HESO and others. An edition that still has HES keeps its rule."""
    prog = {"p": ProgramInfo("p", "p", "gen_ed", ProgramRequirements.model_validate({"sections": [sec("Health", sel(
        [{"subjects": ["AAA", "BBB"]}], min_courses=2, sub=[{"where": [{"subjects": ["OLD"], "level_min": 100, "level_max": 199}], "min_courses": 1}]))]}))}
    cfg = EngineConfig(renamed_subjects={"OLD": ("AAA", "CCC")})
    build = lambda codes: CatalogView({c: course(c) for c in codes}, {}, prog, cfg=cfg).programs["p"].rules.sections[0].root
    assert build(["AAA 100", "AAA 200", "BBB 200"]).sub[0].where[0].subjects == ["AAA", "CCC"]
    assert build(["AAA 100", "OLD 100"]).sub[0].where[0].subjects == ["OLD"]
    assert prog["p"].rules.sections[0].root.sub[0].where[0].subjects == ["OLD"]          # the stored rule is not touched


def test_requirements_that_conflict_are_dropped_and_named():
    """AAA 200 and AAA 300 each need the other first, so no horizon helps: the plan still comes back and names what it left out."""
    reqs = {"AAA 200": {"root": C("AAA 300")}, "AAA 300": {"root": C("AAA 200")}}
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 200"), C("BBB 100")]})]}}
    res = generate_plan(cat_of(CODES, reqs, prog), student(), ["p"])
    assert res.status == "verified_with_gaps", (res.status, res.message)
    assert [s["code"] for s in res.skipped] == ["AAA 200"] and "BBB 100" in {i.code for i in res.items}


def test_corequisite_completed_earlier_still_counts():
    reqs = {"AAA 200": {"root": C("AAA 100", timing="concurrent_only")}}
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 200")]})]}}
    res = generate_plan(cat_of(CODES, reqs, prog), student(("AAA 100", 0, "completed", "A")), ["p"])
    assert res.status in ("ok", "verified_with_gaps") and {i.code for i in res.items} == {"AAA 200"}, (res.status, res.message)


def test_course_does_not_satisfy_its_own_requisite_select():
    """AAA 400 needs 'another AAA course of level 100+ in the same term': AAA 400 itself must not count."""
    reqs = {"AAA 400": {"root": sel([{"subjects": ["AAA"], "level_min": 100}], min_courses=1, timing="concurrent_only")}}
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 400")]})]}}
    for _ in range(5):
        res = generate_plan(cat_of(CODES, reqs, prog), student(), ["p"])
        assert res.status in ("ok", "verified_with_gaps"), (res.status, res.message)
        t400 = term_of(res, "AAA 400")
        assert any(i.code != "AAA 400" and i.code.startswith("AAA") and i.term <= t400 for i in res.items)


def test_mutually_exclusive_courses_are_not_both_planned():
    """'Credit for AAA 100 or BBB 100, not both'. The cheapest pair from the list would be AAA 100 + BBB 100; AAA 300 needs AAA 100, so BBB 100 must be left out."""
    prog = {"p": {"sections": [sec("Pick", sel([{"codes": ["AAA 100", "BBB 100", "AAA 300"]}], min_courses=2))],
                  "constraints": [{"kind": "mutually_exclusive", "codes": ["AAA 100", "BBB 100"], "text": "credit for either, not both"}]}}
    for _ in range(3):
        res = generate_plan(cat_of(CODES, REQS, prog), student(), ["p"])
        assert res.status in ("ok", "verified_with_gaps"), (res.status, res.message)
        assert "BBB 100" not in {i.code for i in res.items}, [i.code for i in res.items]


def _loads(res, cat):
    out = {}
    for i in res.items:
        out[i.term] = out.get(i.term, 0) + i.credits
    return out


def test_student_credit_cap_applies_to_every_regular_term():
    cat = cat_of(CODES, REQS, PROG, degree_credits=60)
    res = generate_plan(cat, student(), ["p"], PlanOptions(max_credits=14, regular_terms=8))
    assert res.status in ("ok", "verified_with_gaps")
    assert all(v <= 14 for v in _loads(res, cat).values())


def test_light_season_caps_only_that_season():
    cat = cat_of(CODES, REQS, PROG, degree_credits=96)
    res = generate_plan(cat, student(), ["p"], PlanOptions(light_seasons=("spring",), regular_terms=8))
    assert res.status in ("ok", "verified_with_gaps")
    loads = _loads(res, cat)
    spring = [t for t in loads if t % 2 == 1]       # 2026-fall start: odd regular terms are spring
    assert spring and all(loads[t] <= 15 for t in spring)


def test_option_validation():
    with pytest.raises(ValueError):
        PlanOptions(max_credits=0.5)
    with pytest.raises(ValueError):
        PlanOptions(max_credits=30)
    assert PlanOptions(max_credits=4).max_credits == 4      # unit-based schools (Duke) have small term caps


def test_course_that_many_others_need_is_placed_early():
    """P1 (ROADMAP Phase 1): a gateway course with many dependents must not drift into a late term just because nothing penalised it."""
    gate = "GAT 110"
    dependents = [f"DEP {n}" for n in (201, 202, 203, 204, 205, 206)]
    codes = [gate] + dependents + [f"FIL {n}" for n in (101, 102, 103, 104, 105, 106, 107, 108)]
    reqs = {d: {"root": C(gate)} for d in dependents}
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C(gate), *[C(d) for d in dependents]]}),
                               sec("Filler", sel([{"subjects": ["FIL"]}], min_courses=8))]}}
    cat = cat_of(codes, reqs, prog, degree_credits=60)
    for _ in range(5):
        res = generate_plan(cat, student(), ["p"], PlanOptions(regular_terms=8, load="balanced"))
        assert res.status in ("ok", "verified_with_gaps"), res.message
        assert term_of(res, gate) == 0, f"gateway course placed in term {term_of(res, gate)}"


# ---- one impossible requirement must not empty the plan (NC State: CS + gen ed came back as all free electives with 53 skipped)
RENAMED = sel([{"subjects": ["FIT"]}], min_credits=6, sub=[{"where": [{"subjects": ["OLD"], "level_min": 100, "level_max": 199}], "min_credits": 1.0}])
MAJOR = [f"MAJ {n}" for n in range(101, 113)]


def _with_gen_ed(gen_ed_sections, reqs=None, extra=()):
    major = {"sections": [sec("Major core", {"type": "all_of", "children": [C(c) for c in MAJOR] + [C("GHOST 201")]})]}
    codes = [*MAJOR, *CODES, "FIT 100", "FIT 200", *extra]
    return cat_of(codes, reqs or {}, {"major": major, "gened": {"sections": gen_ed_sections}}, degree_credits=60)


def test_a_part_of_a_selection_nothing_matches_does_not_empty_the_plan():
    """The gen-ed fitness rule asks for a credit from a subject code the school has renamed, so no course matches that part. The part is
    reported, the rest of the requirement and every other requirement is still planned, and the message does not claim it is all satisfied."""
    cat = _with_gen_ed([sec("Fitness", RENAMED), sec("Breadth", sel([{"codes": ["BBB 100", "CCC 100"]}], min_courses=1))])
    res = generate_plan(cat, student(), ["major", "gened"], PlanOptions(summers="no"))
    assert res.status == "verified_with_gaps", (res.status, res.message)
    codes = {i.code for i in res.items if i.code}
    assert set(MAJOR) | {"FIT 100", "FIT 200"} <= codes and codes & {"BBB 100", "CCC 100"}
    assert {s["code"] for s in res.skipped} == {"GHOST 201", "Fitness: at least 1 credit from OLD 100-199"}
    assert all(a["percent"] > 85 for a in res.audits), [(a["slug"], a["percent"]) for a in res.audits]
    assert "satisfied" not in res.message and "Still open: Major core, Fitness" in res.message


def test_only_the_requirement_that_cannot_be_met_is_dropped():
    """AAA 200 and AAA 300 need each other. The solver's own conflict set can name every requirement in the plan; only this one may go."""
    cat = _with_gen_ed([sec("Loop", C("AAA 200")), sec("Breadth", C("BBB 100"))], {"AAA 200": {"root": C("AAA 300")}, "AAA 300": {"root": C("AAA 200")}})
    res = generate_plan(cat, student(), ["major", "gened"], PlanOptions(summers="no"))
    assert res.status == "verified_with_gaps", (res.status, res.message)
    assert {s["code"] for s in res.skipped} == {"GHOST 201", "gened: Loop"}
    assert set(MAJOR) | {"BBB 100"} <= {i.code for i in res.items}
    assert "satisfied" not in res.message


def test_an_option_with_an_unfillable_part_is_avoided_when_another_option_works():
    cat = _with_gen_ed([sec("Fitness or breadth", {"type": "any_of", "children": [RENAMED, C("BBB 200")]})])
    res = generate_plan(cat, student(), ["major", "gened"], PlanOptions(summers="no"))
    assert "BBB 200" in {i.code for i in res.items} and {s["code"] for s in res.skipped} == {"GHOST 201"}
    assert next(a for a in res.audits if a["slug"] == "gened")["status"] == "satisfied"


def test_a_plan_that_meets_nothing_is_not_called_satisfied():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("GHOST 101"), C("GHOST 102")]})]}}
    res = generate_plan(cat_of(CODES, {}, prog, degree_credits=30), student(), ["p"])
    assert res.audits[0]["percent"] == 0 and "satisfied" not in res.message and "Still open: Core" in res.message


def test_a_complete_plan_still_says_every_requirement_is_satisfied():
    res = generate_plan(cat_of(CODES, REQS, PROG), student(), ["p"])
    assert res.message.startswith("Every requirement the engine can check is satisfied.")


def test_repeating_a_course_does_not_pass_its_credit_limit():
    """UNC Environmental Microbiology minor: "three courses", where only 3 credits of a repeatable one may count. Planning it twice filled two
    of the three places in the planner but only one in the audit."""
    rep = CourseInfo("ENV 335", "ENV", "335", title="Topics", credits_min=3.0, credits_max=3.0, repeatable=True)
    codes = ["ENV 101", "ENV 102", "ENV 335"]
    pool = sel([{"codes": codes}], min_courses=3, sub=[{"where": [{"codes": ["ENV 335"]}], "max_credits": 3}])
    cat = cat_of(codes, {}, {"p": {"sections": [sec("Core", pool)]}})
    cat.courses["ENV 335"] = rep
    for _ in range(5):
        res = generate_plan(cat, student(), ["p"], PlanOptions(regular_terms=8))
        assert res.status in ("ok", "verified_with_gaps") and {i.code for i in res.items if i.code} >= set(codes), res.message
