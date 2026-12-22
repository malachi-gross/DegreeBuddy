"""ROADMAP Phase 1 / P0: a capped course beyond its limit must earn no credit, and Auto-plan must never schedule it.

Observed on the live site (UNC computer science + neuroscience minor): Auto-plan scheduled 5 first-year seminars and 5 LFIT
courses though the school's rules allow one of each, and the plan still read 100%.

These tests reproduce that offline with a small made-up catalog (no real school data). They started life in Phase 0 as strict xfails
and now pass. What was wrong, and what fixed it:
  * the planner ignored a requirement's own `max_courses` / `max_credits` and used capped pool courses as filler
    -> `planner/generate.py` caps them (every member of an overfilled requirement, courses named outright excepted), and
       `generate_plan` re-solves when the audit still finds a course that earns no credit
  * program-wide caps (`limits` on a constraint) were "not checked automatically" by the audit and not modelled by the planner
    -> `engine/audit.py` evaluates them; `planner/generate.py` models them (`compile_limit_constraints`)
  * the degree total counted courses over a cap
    -> `AuditResult.no_credit`, subtracted from `min_total_credits`; `audit_programs` decides across ALL tracked programs, because
       a course over a limit in one program but used by another still earns credit
Real-data check: `python -m degreebuddy.tools.plan_sweep` plans every program together with the school's gen-ed framework and fails if
any plan contains a course that earns no credit or breaks a limit.

Other behaviour the roadmap says to protect is covered elsewhere: prerequisite warnings (`test_engine.py::test_prereq_before_vs_concurrent`),
overload and duplicates (`test_engine.py::test_validate_plan_flags_order_load_and_duplicates`), saving after a reload (`test_accounts.py`).
The frontend has no test runner, so its behaviour (minor tracking on the board, duplicate blocking in the UI) is not protected by tests yet.
"""
import pytest
pytest.importorskip("ortools")
from degreebuddy.core.rules import ProgramRequirements
from degreebuddy.engine import CatalogView, EngineConfig, Enrollment, StudentProfile, StudentRecord, Status, audit_program, audit_programs
from degreebuddy.engine.catalog import ProgramInfo
from degreebuddy.planner import generate_plan
from degreebuddy.tests.test_planner import C, course, sec, sel

SEM = [f"SEM {n}" for n in (101, 102, 103, 104, 105)]      # stand-ins for first-year seminars
CORE = ["AAA 100", "AAA 200"]
ELE = ["ELE 100", "ELE 200", "ELE 300", "ELE 400"]
EVERYTHING = SEM + ELE
CORE_SECTION = sec("Core", {"type": "all_of", "children": [C(c) for c in CORE]})
SEMINAR_CAP_TEXT = "At most one first-year seminar may count toward the program."


def catalog(program: dict, degree_credits=21):
    cat_courses = {c: course(c, cr=3.0) for c in CORE + EVERYTHING}
    prog = ProgramInfo("p", "p", "major", ProgramRequirements.model_validate(program))
    return CatalogView(cat_courses, {}, {"p": prog}, cfg=EngineConfig(degree_credits=degree_credits))


def student(*codes_with_term):
    return StudentRecord([Enrollment(c, t, "planned") for c, t in codes_with_term], StudentProfile(cohort="2026-fall"))


# A cap that applies to the whole program, as the rule parser records it today.
WHOLE_PROGRAM_CAP = {
    "sections": [CORE_SECTION, sec("Anything", sel([{"codes": EVERYTHING}], min_courses=5))],
    "constraints": [{"kind": "program_sub_limit", "scope": "program", "text": SEMINAR_CAP_TEXT,
                     "limits": [{"where": [{"codes": SEM}], "max_courses": 1}]}],
}
# A cap inside one requirement: this already works.
INSIDE_ONE_REQUIREMENT = {
    "sections": [CORE_SECTION, sec("Seminar", sel([{"codes": SEM}], min_courses=1, max_courses=1))],
}


# ---- behaviour that works today and must keep working -------------------------------------------------------------

def test_cap_inside_one_requirement_gives_no_credit_beyond_the_cap():
    cat = catalog(INSIDE_ONE_REQUIREMENT)
    st = student(*[(c, i) for i, c in enumerate(CORE + SEM)])            # 5 seminars taken, one allowed in this requirement
    audit = audit_program(cat, st, "p")
    seminar = next(s for s in audit.sections if s.name == "Seminar").result
    assert len([c for c in seminar.codes if c.startswith("SEM")]) == 1
    assert audit.status == Status.SATISFIED                              # the one counted seminar meets the requirement


# ---- courses over a cap earn no credit (Phase 1) ------------------------------------------------------------------

def test_extra_capped_courses_are_reported_as_earning_no_credit():
    cat = catalog(INSIDE_ONE_REQUIREMENT)
    st = student(*[(c, i) for i, c in enumerate(CORE + SEM)])            # 5 seminars, one allowed
    audit = audit_program(cat, st, "p")
    assert len(audit.no_credit) == 4 and all(n["code"] in SEM for n in audit.no_credit)
    assert sum(n["credits"] for n in audit.no_credit) == 12


def test_degree_total_leaves_out_courses_that_earn_no_credit():
    prog = {**INSIDE_ONE_REQUIREMENT, "constraints": [{"kind": "min_total_credits", "scope": "overall", "value": 21, "text": "Complete 21 credit hours."}]}
    cat = catalog(prog)
    st = student(*[(c, i) for i, c in enumerate(CORE + SEM)])            # 7 courses = 21 credits, but 4 earn nothing
    total = next(c for c in audit_program(cat, st, "p").constraints if c["kind"] == "min_total_credits")
    assert total["actual"] == 9 and total["status"] == "unsatisfied"


def test_a_course_over_the_cap_in_one_program_still_counts_if_another_tracked_program_uses_it():
    capped = {"sections": [CORE_SECTION, sec("Seminar", sel([{"codes": SEM}], min_courses=1, max_courses=1))]}
    uses_them = {"sections": [sec("Seminars too", sel([{"codes": SEM[1:]}], min_courses=4))]}
    cat = CatalogView({c: course(c, cr=3.0) for c in CORE + SEM}, {}, {
        "a": ProgramInfo("a", "a", "major", ProgramRequirements.model_validate(capped)),
        "b": ProgramInfo("b", "b", "major", ProgramRequirements.model_validate(uses_them))}, cfg=EngineConfig())
    st = student(*[(c, i) for i, c in enumerate(CORE + SEM)])
    _, alone = audit_programs(cat, st, ["a"])
    _, together = audit_programs(cat, st, ["a", "b"])
    assert len(alone) == 4 and together == []


# ---- program-wide caps and Auto-plan (fixed in Phase 1) -----------------------------------------------------------

def test_audit_flags_more_seminars_than_the_program_allows():
    cat = catalog(WHOLE_PROGRAM_CAP)
    st = student(*[(c, i) for i, c in enumerate(CORE + SEM)])            # 5 seminars, 1 allowed
    cap = next(c for c in audit_program(cat, st, "p").constraints if c["kind"] == "program_sub_limit")
    assert cap["status"] == "unsatisfied"


def test_plan_over_a_program_wide_cap_is_not_reported_satisfied():
    cat = catalog(WHOLE_PROGRAM_CAP)
    st = student(*[(c, i) for i, c in enumerate(CORE + SEM)])
    audit = audit_program(cat, st, "p")
    assert audit.status not in (Status.SATISFIED, Status.UNKNOWN)


def test_courses_over_the_cap_do_not_count_toward_the_degree_total():
    overall_cap = {**WHOLE_PROGRAM_CAP["constraints"][0], "scope": "overall"}       # "only one counts toward the degree"
    prog = {**WHOLE_PROGRAM_CAP, "constraints": [overall_cap, {"kind": "min_total_credits", "scope": "overall", "value": 21, "text": "Complete 21 credit hours."}]}
    cat = catalog(prog)
    st = student(*[(c, i) for i, c in enumerate(CORE + SEM)])            # 7 courses = 21 credits, but 4 seminars are over the cap (9 credits count)
    total = next(c for c in audit_program(cat, st, "p").constraints if c["kind"] == "min_total_credits")
    assert total["status"] == "unsatisfied" and total["actual"] == 9


def test_autoplan_respects_a_cap_inside_one_requirement():
    cat = catalog(INSIDE_ONE_REQUIREMENT)
    for _ in range(40):                                                  # non-deterministic solver: 40 runs makes a pass by luck negligible
        res = generate_plan(cat, StudentRecord([], StudentProfile(cohort="2026-fall")), ["p"])
        assert res.status == "ok"
        assert sum(i.code in SEM for i in res.items if i.code) == 1


def test_autoplan_never_schedules_more_seminars_than_the_program_allows():
    cat = catalog(WHOLE_PROGRAM_CAP)
    for _ in range(6):                                                   # the solver is non-deterministic
        res = generate_plan(cat, StudentRecord([], StudentProfile(cohort="2026-fall")), ["p"])
        assert sum(i.code in SEM for i in res.items if i.code) <= 1


def test_autoplan_meets_a_program_wide_minimum_with_courses_the_program_counts():
    """'Of the three electives, two must be 300+' spans every section, so it is a constraint with limits. The planner must pick
    enough 300+ electives, and an unrelated 400-level course elsewhere must not satisfy it."""
    prog = {"sections": [CORE_SECTION, sec("Electives", sel([{"codes": ELE}], min_courses=3))],
            "constraints": [{"kind": "program_sub_limit", "scope": "program", "text": "Two of the three electives must be 300 or above.",
                             "limits": [{"where": [{"level_min": 300}], "min_courses": 2}]}]}
    cat = catalog(prog)
    for _ in range(4):
        res = generate_plan(cat, StudentRecord([], StudentProfile(cohort="2026-fall")), ["p"])
        assert res.status in ("ok", "verified_with_gaps"), res.message
        limit = next(c for c in res.audits[0]["constraints"] if c.get("limits"))
        assert limit["status"] == "satisfied"
