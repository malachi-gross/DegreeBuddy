"""A plan the site called 100% complete that would not have graduated the student (new-student test, 23 December 2026).

The first half replays that real plan. The rest pins each cause down with a small made-up catalog."""
import json
from dataclasses import replace
from datetime import date
from pathlib import Path
import pytest
pytest.importorskip("ortools")
from degreebuddy.core.fixes import amend, apply_fixes, attach_pairs, pairs_in_blocks
from degreebuddy.core.rules import ProgramRequirements, Requisites
from degreebuddy.engine import CatalogView, EngineConfig, Enrollment, StudentProfile, StudentRecord, Status, audit_program
from degreebuddy.engine.audit import for_student
from degreebuddy.engine.catalog import CourseInfo, ProgramInfo
from degreebuddy.engine.restrictions import repeat_limit, restriction
from degreebuddy.planner import PlanOptions, generate_plan
from degreebuddy.platforms.courseleaf import parse_requirement_blocks
from degreebuddy.schools import get_school
from degreebuddy.tests.test_planner import C, cat_of, course, sec, sel

REAL = json.loads((Path(__file__).parent / "fixtures" / "unc_biology_100_percent.json").read_text())
MAJOR, GEN_ED = "biology-major-bs", "ideas-in-action"
SEPT, DEC = date(2026, 8, 20), date(2026, 12, 23)


# ---------------------------------------------------------------- the real plan
@pytest.fixture(scope="module")
def real():
    pack = get_school("unc")
    fixes = pack.rule_fixes["2026-27"]
    courses = {c["code"]: CourseInfo(c["code"], *c["code"].split(), title=c["title"], credits_min=c["credits_min"], credits_max=c["credits_max"],
                                     attributes=c["attributes"]) for c in REAL["courses"]}
    programs = {s: ProgramInfo(s, s, "major", ProgramRequirements.model_validate(apply_fixes(s, r, fixes))) for s, r in REAL["programs"].items()}
    return CatalogView(courses, {}, programs, cfg=EngineConfig.from_dict({**pack.engine, "section_only_attributes": pack.section_only_attributes}))


def real_audit(cat, slug, extra=(), without=()):
    enr = [Enrollment(c, t, "planned") for c, t in [*REAL["plan"], *extra] if c not in without]
    return audit_program(cat, StudentRecord(enr, StudentProfile(cohort="2026-fall")), slug)


def node(result, label):
    if label in (result.label, result.text):
        return result
    return next((hit for c in result.children if (hit := node(c, label))), None)


def find(audit, label):
    return next(hit for s in audit.sections if (hit := node(s.result, label)))


def test_the_missing_chemistry_lab_is_missing(real):
    a = real_audit(real, MAJOR)
    assert find(a, "CHEM 102").status == Status.SATISFIED
    assert find(a, "CHEM 102L").status == Status.UNSATISFIED
    assert a.percent < 100
    assert find(real_audit(real, MAJOR, [("CHEM 102L", 3)]), "CHEM 102L").status == Status.SATISFIED


def test_nine_focus_capacities_need_nine_courses(real):
    a = real_audit(real, GEN_ED)
    group = next(s for s in a.sections if s.name == "Focus Capacities").result.children[0]
    used = [c for child in group.children for c in child.codes]
    assert len(group.children) == 9 and len(used) == len(set(used))       # no course twice
    assert sum(c.status == Status.SATISFIED for c in group.children) < 9  # and this plan does not have nine
    assert a.status == Status.PARTIAL


def test_biology_101_is_not_a_first_year_seminar(real):
    seminar = find(real_audit(real, GEN_ED), "First-Year Seminar or First-Year Launch")
    assert seminar.status == Status.UNKNOWN and "BIOL 101" in " ".join(seminar.notes)
    assert find(real_audit(real, GEN_ED, [("AAAD 50", 1)]), "First-Year Seminar or First-Year Launch").codes == ["AAAD 50"]


def test_divisions_are_for_a_person_to_confirm(real):
    d = next(s for s in real_audit(real, GEN_ED).sections if s.name == "Disciplinary Distribution").result
    assert d.status == Status.UNKNOWN


def test_one_course_does_not_fill_a_core_slot_and_an_elective(real):
    a = real_audit(real, MAJOR, [("BIOL 278L", 6)])
    core = find(a, "An organismal structure and diversity course")
    electives = find(a, "Four biology electives")
    assert not set(core.codes) & set(electives.codes)


def test_no_100_percent_with_something_to_confirm(real):
    shown = for_student(real, real_audit(real, GEN_ED).to_dict())
    assert shown["percent"] < 100 and "Campus Life Experience" in shown["to_confirm"]
    major = for_student(real, real_audit(real, MAJOR).to_dict())
    assert major["credits_short"] > 0 and major["percent"] < 100


# ------------------------------------------------------------ courses in one cell
CELL = ('<div id="requirementstextcontainer"><table class="sc_courselist"><tbody>'
        '<tr><td class="codecol"><a class="bubblelink code" title="AAA 100">AAA 100</a><br/><span>&amp; <a class="bubblelink code" title="AAA 100L">100L</a></span></td><td>Intro and Lab</td><td class="hourscol">4</td></tr>'
        '<tr><td class="codecol"><a class="bubblelink code" title="BBB 100">BBB 100</a></td><td>Alone</td><td class="hourscol">3</td></tr></tbody></table></div>')


def test_every_course_of_a_cell_is_read():
    rows = parse_requirement_blocks(CELL)[0]["rows"]
    assert (rows[0]["codes"], rows[0]["with_codes"]) == (["AAA 100"], [["AAA 100L"]])
    assert "with_codes" not in rows[1]
    assert pairs_in_blocks(parse_requirement_blocks(CELL)) == {"AAA 100": ["AAA 100L"]}


def test_a_pair_is_whole_in_a_requirement_and_one_pick_in_a_list():
    rules = {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("BBB 100")]}), sec("Pick", sel([{"codes": ["AAA 200", "CCC 100"]}], min_courses=1))]}
    fixed = attach_pairs(rules, {"AAA 100": ["AAA 100L"], "AAA 200": ["AAA 200L"]})
    ProgramRequirements.model_validate(fixed)
    assert [c["code"] for c in fixed["sections"][0]["root"]["children"][0]["children"]] == ["AAA 100", "AAA 100L"]
    f = fixed["sections"][1]["root"]["pool"]["include"][0]
    assert (f["codes"], f["bundles"]) == (["CCC 100"], [["AAA 200", "AAA 200L"]])
    assert attach_pairs(fixed, {"AAA 100": ["AAA 100L"], "AAA 200": ["AAA 200L"]}) == fixed          # applying it again changes nothing


def test_a_course_the_page_also_lists_alone_is_left_to_a_person():
    rows = [{"kind": "course", "codes": ["AAA 100"], "with_codes": [["AAA 100L"]]}, {"kind": "course", "codes": ["AAA 100"]}]
    assert pairs_in_blocks([{"kind": "table", "rows": rows}]) == {}


# ------------------------------------------------------------- one course, one slot
def tagged(tags: dict[str, list[str]], program: dict, special: dict | None = None, **kw):
    courses = {c: course(c, attrs={"x.cat": t}) for c, t in tags.items()}
    return CatalogView(courses, {}, {"p": ProgramInfo("p", "p", "major", ProgramRequirements.model_validate(program))}, cfg=EngineConfig(section_only_attributes=special or {}, **kw))


def cats(*names, **kw):
    return {"type": "all_of", "distinct": True, "children": [sel([{"attributes": [f"x.cat:{n}"]}], min_courses=1, label=n) for n in names], **kw}


def taken(*codes): return StudentRecord([Enrollment(c, i, "completed", "A") for i, c in enumerate(codes)], StudentProfile(cohort="2026-fall"))


def test_courses_are_assigned_so_that_as_many_categories_as_possible_are_met():
    # AAA 100 fits both; taking it for A (the first category) would leave B empty and call a finished student short
    cat = tagged({"AAA 100": ["A", "B"], "AAA 200": ["A"]}, {"sections": [sec("Categories", cats("A", "B"))]})
    assert audit_program(cat, taken("AAA 100", "AAA 200"), "p").status == Status.SATISFIED
    one = audit_program(cat, taken("AAA 100"), "p")
    assert one.status == Status.PARTIAL and one.percent == 50


def test_planner_gives_each_category_its_own_course():
    cat = tagged({"AAA 100": ["A", "B", "C"], "AAA 200": ["A"], "AAA 300": ["B"], "AAA 400": ["C"]}, {"sections": [sec("Categories", cats("A", "B", "C"))]})
    res = generate_plan(cat, StudentRecord([], StudentProfile(cohort="2026-fall")), ["p"])
    assert len({i.code for i in res.items}) == 3 and res.status in ("ok", "verified_with_gaps") and res.complete


def test_a_tag_for_special_sections_never_proves_a_requirement():
    prog = {"sections": [sec("Seminar", sel([{"attributes": ["x.cat:SEM", "x.cat:LAUNCH"]}], min_courses=1, max_courses=1))]}
    cat = tagged({"AAA 100": ["LAUNCH"], "SEM 100": ["SEM"]}, prog, {"x.cat:LAUNCH": "only launch sections count"})
    a = audit_program(cat, taken("AAA 100"), "p")
    assert a.status == Status.UNKNOWN and not a.no_credit
    assert audit_program(cat, taken("AAA 100", "SEM 100"), "p").sections[0].result.codes == ["SEM 100"]
    assert [i.code for i in generate_plan(cat, StudentRecord([], StudentProfile(cohort="2026-fall")), ["p"]).items] == ["SEM 100"]


def test_any_course_described_as_a_category_needs_confirming():
    prog = {"sections": [sec("Humanities", sel([{"any_course": True, "description": "approved humanities course"}], min_courses=1))]}
    a = audit_program(tagged({"AAA 100": []}, prog), taken("AAA 100"), "p")
    assert a.status == Status.UNKNOWN and "approved humanities course" in " ".join(a.sections[0].result.notes)


def test_a_course_to_confirm_is_not_picked_at_random():
    prog = {"sections": [sec("Humanities", sel([{"any_course": True, "description": "approved humanities course"}], min_courses=1))]}
    codes = ["AAA 100", "AAA 200", "AAA 300", "AAA 400"]
    def result(n): return audit_program(tagged({c: [] for c in codes}, prog), taken(*codes[:n]), "p").sections[0].result
    assert result(2).notes == ["confirm that AAA 100 or AAA 200 counts here: approved humanities course"]
    assert result(4).notes == ["confirm that AAA 100, AAA 200, AAA 300 or another course counts here: approved humanities course"]
    assert all(result(n).status == Status.UNKNOWN and result(n).codes == [] for n in (2, 4))


def test_a_prerequisite_named_twice_is_said_once():
    from degreebuddy.engine.plan import _requisite_message
    opt = {"kind": "course", "code": "AAA 100", "why": "not_in_plan"}
    assert _requisite_message("AAA 200", {"missing": [{"need": "one", "options": [opt, opt]}]}) == "AAA 200: take AAA 100 first"


def test_only_one_first_year_seminar(real):
    """The catalog's note was never enforced, so a plan could hold a second seminar in senior year."""
    a = real_audit(real, GEN_ED, [("AAAD 50", 1), ("AAAD 51", 10)])
    assert [(n["code"], "only one First-Year Seminar" in n["why"]) for n in a.no_credit] == [("AAAD 51", True)]


def test_amendments_can_be_applied_twice():
    rules = {"sections": [sec("Cats", {k: v for k, v in cats("A", "B", "Lab").items() if k != "distinct"})]}
    ch = [{"section": "Cats", "distinct_except": ["Lab"]}, {"section": "Cats", "child": "A", "set": {"within_terms": 2}}, {"section": "Gone", "set": {"optional": True}}]
    once = amend(rules, ch)
    assert once["sections"][0]["root"]["children"][0]["distinct"] and amend(once, ch) == once


# -------------------------------------------------------------- what a plan may hold
CODES = ["AAA 100", "AAA 200", "AAA 300", "AAA 400"]
CORE = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C(c) for c in CODES]})]}}


def plan(cat, enr=(), **opt): return generate_plan(cat, StudentRecord([Enrollment(*e) for e in enr], StudentProfile(cohort="2026-fall")), ["p"], PlanOptions(**opt))


def test_nothing_is_planned_in_a_term_that_is_over():
    cat = cat_of(CODES, {}, CORE, degree_credits=60)
    assert min(i.term for i in plan(cat, today=SEPT).items) == 0           # fall can still be joined in August
    res = plan(cat, today=DEC)
    assert min(i.term for i in res.items) == 1 and res.first_term == 1
    assert any("Fall 2026 is over" in a for a in res.assumptions)


def test_a_course_placed_in_a_past_term_is_kept_even_when_replanning():
    res = plan(cat_of(CODES, {}, CORE, degree_credits=60), [("AAA 100", 0, "planned")], today=DEC, lock_planned=False)
    assert "AAA 100" not in [i.code for i in res.items] and res.audits[0]["status"] == "satisfied"


def test_a_student_past_the_last_term_asked_for_still_gets_a_plan():
    cat = cat_of(CODES, {}, CORE)
    res = generate_plan(cat, StudentRecord([], StudentProfile(cohort="2020-fall")), ["p"], PlanOptions(today=DEC))
    assert res.status in ("ok", "verified_with_gaps") and {i.code for i in res.items} == set(CODES)


def test_permission_and_exam_only_courses_are_not_picked_to_fill_a_pool():
    cat = cat_of(["AAA 100", "AAA 101", "AAA 102", "AAA 300"], {}, {"p": {"sections": [sec("Two", sel([{"subjects": ["AAA"]}], min_courses=1))]}})
    cat.courses["AAA 100"].restriction = ("permission", "Permission of the instructor")
    cat.courses["AAA 101"].restriction = ("exam", "Credit awarded on the basis of an exam")
    cat.courses["AAA 102"].restriction = ("group", "Restricted to Example Scholars")
    assert [i.code for i in plan(cat).items] == ["AAA 300"]


def test_a_required_permission_course_is_planned_with_a_note():
    cat = cat_of(["AAA 100"], {}, {"p": {"sections": [sec("Thesis", C("AAA 100"))]}})
    cat.courses["AAA 100"].restriction = ("permission", "Permission of the instructor")
    (item,) = plan(cat).items
    assert "needs permission" in " ".join(item.flags)


def test_a_repeatable_course_stops_at_its_limit():
    cat = cat_of(["AAA 100", "AAA 200", "AAA 300"], {}, {"p": {"sections": [sec("Three", sel([{"subjects": ["AAA"]}], min_courses=4))]}})
    cat.courses["AAA 100"].repeatable, cat.courses["AAA 100"].repeat_limit = True, 2
    res = plan(cat)
    assert sorted(i.code for i in res.items) == ["AAA 100", "AAA 100", "AAA 200", "AAA 300"]
    five = StudentRecord([Enrollment("AAA 100", t, "planned") for t in range(5)], StudentProfile(cohort="2026-fall"))
    assert audit_program(cat, five, "p").sections[0].result.needs["have_courses"] == 2


def test_first_year_requirements_go_in_the_first_year():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C(c) for c in CODES]}),
                               sec("First year", {"type": "all_of", "children": [C("FYR 101", within_terms=2), sel([{"subjects": ["SEM"]}], min_courses=1, within_terms=2)]})]}}
    cat = cat_of([*CODES, "FYR 101", "SEM 400", "SEM 401"], {}, prog, degree_credits=90)
    terms = {i.code: i.term for i in plan(cat).items}
    assert terms["FYR 101"] <= 1 and min(t for c, t in terms.items() if c and c.startswith("SEM")) <= 1
    late = {i.code: i.term for i in plan(cat, [("AAA 100", 4, "completed", "A")]).items}          # the first year is over: next, not never
    assert late["FYR 101"] <= 6                             # term 5 is a summer, which this student needs anyway
    a = audit_program(cat, StudentRecord([Enrollment("FYR 101", 9, "planned")], StudentProfile(cohort="2026-fall")), "p")
    assert "Spring 2027" in " ".join(a.sections[1].result.children[0].notes)


def test_a_plan_says_how_much_is_left_blank():
    res = plan(cat_of(CODES, {}, CORE, degree_credits=30))
    assert res.complete and res.blank_credits == 18
    gone = plan(cat_of(CODES[:3], {}, CORE, degree_credits=30))
    assert not gone.complete and gone.skipped


@pytest.mark.parametrize("text,kind", [
    ("Service on the committee. Permission of the instructor.", "permission"),
    ("Permission of the director of undergraduate studies required. Research.", "permission"),
    ("Instructor consent required.", "permission"),
    ("Credit awarded on the basis of national/international examinations in mathematics.", "exam"),
    ("Restricted to Dental Hygiene students.", "group"),
    ("Permission of the instructor for nonmajors. Basic assays.", None),
    ("Prerequisite may be waived with permission of the instructor.", None),
    ("Restricted to sophomores, juniors, and seniors.", None),
    ("Topics include, but are not limited to, disability. Honors version available.", None),
    ("Principles of biology. (See department concerning Advanced Placement credit.) Three lecture hours a week.", None)])
def test_who_can_enroll_is_read_from_the_description(text, kind):
    assert (restriction(text) or (None,))[0] == kind


def test_repeat_limit_uses_whichever_runs_out_first():
    text = "May be repeated for credit. 6 total credits. 4 total completions."
    assert (repeat_limit(text, 1.5), repeat_limit(text, 3), repeat_limit("May be repeated for credit.", 3), repeat_limit(None, 3)) == (4, 2, None, None)


# ---------------------------------------------------------------- the planner says what is wrong, and only says what is true
NEEDS = {"AAA 200": {"root": {"type": "course", "code": "AAA 100"}}}


def needs(rules): return {k: Requisites.model_validate(v) for k, v in rules.items()}


def test_a_failed_plan_names_the_courses_the_student_placed_and_can_move_only_those():
    cat = cat_of(["AAA 100", "AAA 200", "BBB 100"], needs(NEEDS), {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 200")]})]}})
    placed = [("AAA 200", 0, "planned"), ("BBB 100", 3, "planned")]       # AAA 200 cannot be in the first term; BBB 100 is fine
    stuck = plan(cat, placed)
    assert stuck.status not in ("ok", "verified_with_gaps") and [c["code"] for c in stuck.conflicts] == ["AAA 200"]
    assert "you placed" in stuck.message and "rules engine" not in stuck.message
    fixed = plan(cat, placed, move=("AAA 200",))
    at = {i.code: i.term for i in fixed.items}
    assert fixed.status in ("ok", "verified_with_gaps") and at["AAA 100"] < at["AAA 200"] and "BBB 100" not in at


def test_a_course_being_moved_stays_in_the_plan_even_if_nothing_needs_it():
    cat = cat_of(["AAA 100", "AAA 200", "BBB 100"], needs(NEEDS), {"p": {"sections": [sec("Core", C("BBB 100"))]}})
    at = {i.code: i.term for i in plan(cat, [("AAA 200", 0, "planned")], move=("AAA 200",)).items}
    assert at["AAA 100"] < at["AAA 200"]


def test_an_option_the_plan_did_not_need_is_not_listed_as_open():
    cat = cat_of(["AAA 100"], {}, {"p": {"sections": [sec("Core", {"type": "any_of", "children": [C("AAA 100"), C("GONE 100")]})]}})
    res = plan(cat)
    assert res.complete and not res.skipped


def test_a_long_prerequisite_chain_is_followed_past_the_size_limit():
    """Economics minor: 500 general education candidates cut MATH 110 off, and the core then looked impossible."""
    crowd = [f"BBB {n}" for n in range(100, 700)]
    chain = {f"AAA {n + 1}": {"root": {"type": "course", "code": f"AAA {n}"}} for n in range(100, 104)}
    pools = [sec(f"Pool {i}", sel([{"codes": crowd[i * 30:(i + 1) * 30]}], min_courses=1)) for i in range(20)]
    cat = cat_of([*crowd, *(f"AAA {n}" for n in range(100, 105))], needs(chain), {"p": {"sections": [sec("Core", C("AAA 104")), *pools]}})
    res = plan(cat)
    assert not res.skipped and {"AAA 100", "AAA 104"} <= {i.code for i in res.items}


def test_a_lecture_with_its_lab_uses_up_a_level_limit():
    """Geological Sciences minor: "only one course under 200" also covers a lecture + lab."""
    pool = sel([{"codes": ["AAA 105", "AAA 300", "AAA 310"], "bundles": [["AAA 103", "AAA 103L"]]}], min_courses=3, sub=[{"where": [{"level_max": 199}], "max_courses": 1}])
    res = plan(cat_of(["AAA 103", "AAA 103L", "AAA 105", "AAA 300", "AAA 310"], {}, {"p": {"sections": [sec("Pool", pool)]}}))
    assert res.status in ("ok", "verified_with_gaps") and len({c[:7] for c in (i.code for i in res.items) if c in ("AAA 103", "AAA 105")}) <= 1


def test_nc_state_lectures_keep_their_labs():
    fixes = get_school("ncsu").rule_fixes["2026-27"]
    slug = next(s for s, p in fixes["pairs"].items() if p.get("CH 101") == ["CH 102"])
    out = apply_fixes(slug, {"sections": [sec("Core", {"type": "all_of", "children": [C("CH 101")]})]}, fixes)
    assert "CH 102" in json.dumps(out)
    assert not any({"ECI 204", "BCH 455"} & set(p) for p in fixes["pairs"].values())        # unclear on the page: a person has to read them


def test_buddy_never_says_100_percent_with_something_open():
    from degreebuddy.advisor.audit_summary import percent
    whole = {"slug": "p", "status": "satisfied", "sections": [{"type": "select", "status": "satisfied", "weight": 3, "earned": 3, "basis": "planned"}]}
    assert percent(whole) == 100 and percent({**whole, "credits_short": 7}) == 99 and percent({**whole, "to_confirm": ["Campus Life"]}) == 99


def test_the_sweep_reports_plans_a_student_cannot_follow():
    from degreebuddy.planner.generate import PlannedItem, PlanResult
    from degreebuddy.tools.plan_sweep import invalid
    first = {"type": "course", "code": "AAA 100", "within_terms": 2}
    cat = cat_of(["AAA 100", "AAA 200", "AAA 300"], {}, {"p": {"sections": [sec("Core", first)], "total_credits": {"min": 30, "max": 30}}}, degree_credits=60)
    cat.courses["AAA 200"] = replace(cat.courses["AAA 200"], restriction=restriction("Permission of the instructor."))
    cat.courses["AAA 300"] = replace(cat.courses["AAA 300"], restriction=restriction("Credit is awarded on the basis of the AP exam."))
    items = [PlannedItem(c, c, 3.0, t, "course") for c, t in (("AAA 100", 4), ("AAA 200", 0), ("AAA 300", 1))]
    said = " | ".join(invalid(cat, PlanResult("ok", items=items, first_term=1), ["p"], "2026-fall"))
    for part in ("AAA 200 is planned in a term that is over", "AAA 200 needs permission", "AAA 300 is credit by exam", "asks for this by Spring 2027"):
        assert part in said, said


def test_a_rejected_plan_is_tried_again(monkeypatch):
    """The audit rejected the first plan through no fault of the student: another one is found instead of an error."""
    from degreebuddy.planner import generate as g
    real_once, seeds = g._generate_once, []

    def once(*a, **k):
        seeds.append(a[6] if len(a) > 6 else 1)
        res = real_once(*a, **k)
        if len(seeds) == 1:
            res.status = "failed_verification"
        return res
    monkeypatch.setattr(g, "_generate_once", once)
    assert plan(cat_of(CODES, {}, CORE, degree_credits=60)).status in ("ok", "verified_with_gaps") and seeds == [1, 2]


def test_a_part_of_a_choice_may_name_a_lecture_with_its_lab():
    pair = {"bundles": [["AAA 100", "AAA 200"]]}
    node = sel([pair, {"codes": ["AAA 300", "AAA 400"]}], min_courses=2, sub=[{"where": [pair], "min_courses": 1}])
    res = plan(cat_of(CODES, {}, {"p": {"sections": [sec("Pick", node)]}}, degree_credits=60))
    assert res.status in ("ok", "verified_with_gaps") and {"AAA 100", "AAA 200"} <= {i.code for i in res.items}
