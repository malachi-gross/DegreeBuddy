"""Two ways the audit used to call a requirement met when it was not: a lecture + lab bundle that let every course in, and an "additional"
requirement that counted courses the program already used. Found on UNC's Computer Science B.S., whose rules are reproduced here."""
import pytest
from degreebuddy.core.rules import Filter, SelectNode, Selector
from degreebuddy.engine import CatalogView, EngineConfig, Enrollment, StudentProfile, StudentRecord, Status, audit_program
from degreebuddy.engine.additional import needs_own_courses
from degreebuddy.engine.catalog import CourseInfo, ProgramInfo
from degreebuddy.engine.pool import bundles_with, match_selector
from degreebuddy.core.rules import ProgramRequirements

COMP = ["COMP 110", "COMP 210", "COMP 421", "COMP 426", "COMP 431", "COMP 433", "COMP 435", "COMP 455", "COMP 523", "COMP 550"]
OTHER = ["PHYS 118", "PHYS 119", "CHEM 101", "ASTR 100", "ASTR 101", "ASTR 100L", "GEOG 210I", "COMM 113", "MATH 110", "MATH 130", "MATH 347", "MATH 577", "MATH 521", "MATH 522"]
FIVE = "Five additional COMP courses numbered 420 or higher"


def C(code, **kw): return {"type": "course", "code": code, **kw}
def sel(include, **kw): return {"type": "select", "pool": {"include": include}, **kw}
def all_of(*kids): return {"type": "all_of", "children": list(kids)}
def any_of(*kids, **kw): return {"type": "any_of", "children": list(kids), **kw}
def sec(name, root, **kw): return {"name": name, "root": root, **kw}


SCIENCE = sel([{"codes": ["CHEM 101", "PHYS 118", "PHYS 119"]}, {"bundles": [["ASTR 100", "ASTR 100L"], ["ASTR 101", "ASTR 100L"]]}],
              label="Two science courses", min_courses=2)
CS = [sec("Gateway", C("COMP 110")),
      sec("Core", all_of(C("COMP 210"), C("COMP 455"), C("COMP 550"), sel([{"subjects": ["COMP"], "level_min": 420}], label=FIVE, min_courses=5))),
      sec("Additional Requirements", all_of(SCIENCE)),
      sec("Pathway (suggested)", all_of(C("COMP 431"), C("COMP 435"), C("CHEM 101")), optional=True)]
CS_PLAN = ["COMP 110", "COMP 210", "COMP 455", "COMP 550", "COMP 421", "COMP 426", "COMP 431", "COMP 433", "COMP 523", "PHYS 118", "PHYS 119"]


def cat_of(sections, extra=(), tags=None, constraints=(), repeatable=()):
    courses = {}
    for c in [*COMP, *OTHER, *extra]:
        s, n = c.split()
        courses[c] = CourseInfo(c, s, n, title=c, credits_min=1.0 if n.endswith("L") else 3.0, credits_max=3.0, attributes=(tags or {}).get(c, {}), repeatable=c in repeatable)
    rules = ProgramRequirements.model_validate({"sections": sections, "constraints": list(constraints)})
    return CatalogView(courses, {}, {"p": ProgramInfo("p", "p", "major", rules)}, cfg=EngineConfig())


def audit(cat, codes):
    return audit_program(cat, StudentRecord([Enrollment(c, i, "completed", "A") for i, c in enumerate(codes)], StudentProfile()), "p")


def find(a, label):
    def walk(r):
        yield r
        for k in r.children:
            yield from walk(k)
    return next(r for s in a.sections for r in walk(s.result) if r.label == label)


def less(*drop): return [c for c in CS_PLAN if c not in drop]


# ------------------------------------------------------------------ bundles
@pytest.mark.parametrize("instead", [["GEOG 210I", "COMM 113"], ["MATH 110", "MATH 130"], []])
def test_a_bundle_filter_does_not_let_unrelated_courses_in(instead):
    cat = cat_of(CS)
    assert audit(cat, CS_PLAN).status == Status.SATISFIED
    a = audit(cat, less("PHYS 118", "PHYS 119") + instead)
    assert find(a, "Two science courses").status == Status.UNSATISFIED and a.status == Status.PARTIAL and a.percent < 100


def test_a_bundle_counts_once_and_only_whole():
    cat = cat_of(CS)
    science = lambda *codes: find(audit(cat, less("PHYS 118", "PHYS 119") + list(codes)), "Two science courses")
    assert science("PHYS 118", "ASTR 100", "ASTR 100L").status == Status.SATISFIED
    assert science("PHYS 118", "ASTR 100").status == Status.PARTIAL                       # no lab
    assert science("ASTR 100", "ASTR 100L").status == Status.PARTIAL                      # one pick, not two
    assert science("ASTR 100", "ASTR 101", "ASTR 100L").status == Status.PARTIAL          # one lab cannot complete two lectures


def test_a_bundle_meets_a_sub_limit_that_names_it():
    b = [["ASTR 100", "ASTR 100L"]]
    cat = cat_of([sec("S", sel([{"codes": ["CHEM 101"]}, {"bundles": b}], label="x", min_courses=1, sub=[{"where": [{"codes": ["PHYS 118"], "bundles": b}], "min_courses": 1}]))])
    assert audit(cat, ["ASTR 100", "ASTR 100L"]).status == Status.SATISFIED
    assert audit(cat, ["CHEM 101"]).status != Status.SATISFIED


def test_single_course_matching_leaves_bundle_members_to_bundles_with():
    cat, s = cat_of(CS), Selector(include=[Filter(bundles=[["ASTR 100", "ASTR 100L"]])])
    assert not any(match_selector(s, i, cat) for i in cat.courses.values())
    assert bundles_with(s, "ASTR 100L", cat) == [["ASTR 100", "ASTR 100L"]] and bundles_with(s, "PHYS 118", cat) == []


# ------------------------------------------------------- additional courses
def test_additional_courses_exclude_the_ones_the_core_uses():
    cat = cat_of(CS)
    assert find(audit(cat, CS_PLAN), FIVE).codes == ["COMP 421", "COMP 426", "COMP 431", "COMP 433", "COMP 523"]
    a = audit(cat, less("COMP 431"))
    five = find(a, FIVE)
    assert five.status == Status.PARTIAL and len(five.codes) == 4 and not {"COMP 455", "COMP 550"} & set(five.codes)
    assert any("COMP 455" in n and "already used" in n for n in five.notes)
    assert a.status == Status.PARTIAL


@pytest.mark.parametrize("label,own", [
    (FIVE, True), ("Four (4) additional courses from ENGL and/or CMPL", True), ("One additional course", True), ("Additional STEM Electives", True), ("an additional CEE elective", True),
    ("STEM Concentration: Additional Math Elective", True), ("Remaining elective course(s) to total 4 units", True), ("One more course from either list", True),
    ("Six or more additional credit hours chosen from", True), ("At least one other course from the departmental list", True),
    ("Three or more mathematics courses numbered above 500", False), ("At most 1 course from another department, with approval", False), ("Other Restricted Electives", False),
    ("Social Sciences (9 credits from 3 different disciplines plus 3 additional)", False), ("Select two courses (EXSS 593 may be taken for an additional 6 hours)", False),
    ("18 hours of elective courses from other fields of study", False), ("Food Science Electives", False), (None, False)])
def test_which_labels_ask_for_courses_of_their_own(label, own):
    assert needs_own_courses(SelectNode(pool=Selector(include=[Filter(subjects=["COMP"])]), min_courses=1, label=label)) is own


def two(first, second, **kw):
    return cat_of([sec("One", first), sec("Two", second)], **kw)


ONE_MORE = sel([{"subjects": ["MATH"], "level_min": 500}], label="One additional MATH course", min_courses=1)


def test_other_sections_count_too_unless_sharing_is_allowed():
    assert audit(two(C("MATH 521"), ONE_MORE), ["MATH 521"]).status == Status.PARTIAL
    assert audit(two(C("MATH 521"), ONE_MORE), ["MATH 521", "MATH 522"]).status == Status.SATISFIED
    allowed = cat_of([sec("One", C("MATH 521")), sec("Two", ONE_MORE, double_count="allowed")])
    assert audit(allowed, ["MATH 521"]).status == Status.SATISFIED
    stated = cat_of([sec("One", C("MATH 521")), sec("Two", ONE_MORE)],
                    constraints=[{"kind": "no_double_count", "text": "The same courses can be used to fulfill multiple requirements within the major (double counting allowed)."}])
    assert find(audit(stated, ["MATH 521"]), "One additional MATH course").status == Status.SATISFIED


def test_general_education_and_free_electives_still_share():
    tags = {"MATH 521": {"x.gened": ["Q"]}}
    assert audit(two(sel([{"attributes": ["x.gened:Q"]}], min_courses=1), ONE_MORE, tags=tags), ["MATH 521"]).status == Status.SATISFIED
    assert audit(two(sel([{"any_course": True}], min_courses=1), ONE_MORE), ["MATH 521"]).status == Status.SATISFIED


ELECTIVE = sel([{"subjects": ["MATH"], "level_min": 500}], label="MATH elective", min_courses=1)
def one(*nodes, **kw): return cat_of([sec("One", all_of(*nodes), **kw)])


def test_an_elective_refuses_what_its_own_section_requires_by_name():
    cat = one(C("MATH 521"), ELECTIVE)
    assert audit(cat, ["MATH 521"]).status == Status.PARTIAL and audit(cat, ["MATH 521", "MATH 522"]).status == Status.SATISFIED
    choice = one(any_of(C("MATH 521"), C("MATH 522")), ELECTIVE)
    assert audit(choice, ["MATH 521"]).status == Status.PARTIAL and audit(choice, ["MATH 521", "MATH 522"]).status == Status.SATISFIED      # the spare option counts


def test_the_smaller_of_two_options_is_the_one_used_up():
    lab = {"codes": ["ASTR 100", "ASTR 100L", "ASTR 101"]}                                 # ASTR 100L is one credit, the others three
    for pair in (["ASTR 100", "ASTR 100L"], ["ASTR 100L", "ASTR 100"]):
        cat = one(any_of(*map(C, pair)), sel([lab], label="Astronomy electives", min_credits=3))
        assert audit(cat, ["ASTR 100", "ASTR 100L"]).status == Status.SATISFIED


def test_an_elective_still_shares_everywhere_else():
    assert audit(two(C("MATH 521"), ELECTIVE), ["MATH 521"]).status == Status.SATISFIED                        # named by another section
    assert audit(two(C("MATH 521"), {**ELECTIVE, "exclusive": True}), ["MATH 521"]).status == Status.PARTIAL      # unless the rule says so
    assert audit(one(C("MATH 521"), ELECTIVE, double_count="allowed"), ["MATH 521"]).status == Status.SATISFIED
    other = sel([{"codes": ["MATH 521"]}], label="Theory", min_courses=1)
    assert audit(one(C("COMP 110"), other, ELECTIVE), ["COMP 110", "MATH 521"]).status == Status.SATISFIED        # another pool, not a named course


@pytest.mark.parametrize("label", ["Total of two MATH courses", "Two classes total (including the core course)", "A total of 2 MATH courses"])
def test_a_running_total_counts_the_named_courses(label):
    total = sel([{"subjects": ["MATH"], "level_min": 500}], label=label, min_courses=2)
    assert audit(one(C("MATH 521"), total), ["MATH 521", "MATH 522"]).status == Status.SATISFIED


def test_a_pool_of_only_named_courses_means_taking_one_again():
    again = sel([{"codes": ["MATH 521"]}], label="MATH 521 may be repeated", min_courses=1)
    assert audit(one(C("MATH 521"), again), ["MATH 521"]).status == Status.SATISFIED


def test_an_additional_requirement_does_not_reuse_an_elective():
    cat = one(C("MATH 521"), ELECTIVE, sel([{"subjects": ["MATH"]}], label="One additional MATH course", min_courses=1))
    assert audit(cat, ["MATH 521", "MATH 522"]).status == Status.PARTIAL
    assert audit(cat, ["MATH 521", "MATH 522", "MATH 577"]).status == Status.SATISFIED


def test_the_planner_and_swaps_keep_an_elective_apart_from_the_core():
    pytest.importorskip("ortools")
    from degreebuddy.planner.generate import generate_plan
    from degreebuddy.planner.swap import find_swaps
    cat = one(C("MATH 521"), ELECTIVE)
    res = generate_plan(cat, plan_of([]), ["p"])
    codes = [i.code for i in res.items if i.code]
    assert not res.skipped and audit(cat, codes).status == Status.SATISFIED and "MATH 521" in codes and {"MATH 522", "MATH 577"} & set(codes)
    swaps = find_swaps(cat, plan_of(["MATH 521", "MATH 522"]), ["p"], "MATH 522")
    assert swaps.needed and [x.code for x in swaps.swaps] == ["MATH 577"]


def test_a_second_option_of_one_of_these_is_free_to_count():
    core = any_of(C("MATH 347"), C("MATH 577"))
    assert audit(two(core, ONE_MORE), ["MATH 577"]).status == Status.PARTIAL
    assert audit(two(core, ONE_MORE), ["MATH 347", "MATH 577"]).status == Status.SATISFIED


def test_a_flexible_pool_gives_way_when_it_has_another_choice():
    flexible = sel([{"codes": ["MATH 521", "PHYS 118"]}], label="Pick one", min_courses=1)
    a = audit(cat_of([sec("One", all_of(flexible, ONE_MORE))]), ["MATH 521", "PHYS 118"])
    assert a.status == Status.SATISFIED and find(a, "Pick one").codes == ["PHYS 118"] and find(a, "One additional MATH course").codes == ["MATH 521"]


def test_two_additional_requirements_do_not_share_a_course():
    again = {**ONE_MORE, "label": "One other MATH course"}
    cat = cat_of([sec("One", all_of(ONE_MORE, again))])
    assert audit(cat, ["MATH 521"]).status == Status.PARTIAL
    assert audit(cat, ["MATH 521", "MATH 522"]).status == Status.SATISFIED


def test_only_the_track_in_force_uses_courses():
    cat = cat_of([sec("A", all_of(C("MATH 521"), C("PHYS 118")), alternative_of="t"), sec("B", C("CHEM 101"), alternative_of="t"), sec("More", ONE_MORE)])
    a = audit(cat, ["CHEM 101", "MATH 521"])
    assert a.alternatives["t"]["chosen"] == "B" and a.status == Status.SATISFIED
    assert audit(cat, ["PHYS 118", "MATH 521"]).status == Status.PARTIAL


# -------------------------------------------------------- planner and swaps
def plan_of(codes): return StudentRecord([Enrollment(c, i, "planned") for i, c in enumerate(codes)], StudentProfile(cohort="2026-fall"))


def test_the_planner_schedules_enough_courses():
    pytest.importorskip("ortools")
    from degreebuddy.planner.generate import generate_plan
    cat = cat_of(CS)
    res = generate_plan(cat, plan_of([]), ["p"])
    codes = {i.code for i in res.items if i.code}
    assert res.status in ("ok", "verified_with_gaps") and audit(cat, sorted(codes)).status == Status.SATISFIED
    assert sum(c.startswith("COMP") and int(c[5:8]) >= 420 for c in codes) == 7           # 455 and 550, and five more


def test_the_planner_can_use_a_bundle_and_never_splits_one():
    pytest.importorskip("ortools")
    from degreebuddy.planner.generate import generate_plan
    only = sel([{"bundles": [["ASTR 100", "ASTR 100L"], ["CHEM 101", "PHYS 118"]]}], label="Lecture and lab", min_courses=2)
    cat = cat_of([sec("S", only)])
    res = generate_plan(cat, plan_of([]), ["p"])
    assert {i.code for i in res.items if i.code} == {"ASTR 100", "ASTR 100L", "CHEM 101", "PHYS 118"} and not res.skipped


def test_an_additional_requirement_this_edition_cannot_meet_is_the_only_one_left_out():
    pytest.importorskip("ortools")
    from degreebuddy.planner.generate import generate_plan
    pool = ["PHYS 118", "PHYS 119", "PHYS 999"]                                            # PHYS 999 is not in the catalog
    cat = cat_of([sec("S", all_of(C("COMP 110"), sel([{"codes": pool}], label="Two PHYS", min_courses=2), sel([{"codes": pool}], label="One additional PHYS", min_courses=1)))])
    res = generate_plan(cat, plan_of([]), ["p"])
    assert [s["code"] for s in res.skipped] == ["One additional PHYS"] and {"COMP 110", "PHYS 118", "PHYS 119"} <= {i.code for i in res.items}


def test_dropping_an_additional_course_needs_a_replacement():
    pytest.importorskip("ortools")
    from degreebuddy.planner.swap import find_swaps
    res = find_swaps(cat_of(CS), plan_of(CS_PLAN), ["p"], "COMP 431")
    assert res.needed and [s.code for s in res.swaps] == ["COMP 435"]                      # a suggested pathway naming COMP 431 does not veto it
    spare = find_swaps(cat_of(CS), plan_of([*CS_PLAN, "COMP 435"]), ["p"], "COMP 431")
    assert spare.needed is False                                                           # a sixth course really is spare


def test_swaps_in_a_pool_with_bundles():
    pytest.importorskip("ortools")
    from degreebuddy.planner.swap import find_swaps
    cat = cat_of(CS)
    offered = lambda codes, drop: {s.code for s in find_swaps(cat, plan_of(codes), ["p"], drop).swaps}
    assert offered(CS_PLAN, "PHYS 119") == {"CHEM 101"}
    assert offered([*less("PHYS 119"), "ASTR 100", "ASTR 100L"], "ASTR 100") == {"ASTR 101", "CHEM 101", "PHYS 119"}      # the lab is already planned


def test_a_credit_maximum_counts_whole_courses():
    pytest.importorskip("ortools")
    from degreebuddy.planner.generate import generate_plan
    math = {"codes": ["MATH 110", "MATH 130"]}                                              # three credits each, so "at most 4" lets one count
    pool = sel([math, {"codes": ["PHYS 118", "ASTR 100L"]}], label="Science", min_credits=7, sub=[{"where": [math], "max_credits": 4}])
    cat = cat_of([sec("Math", all_of(C("MATH 110"), C("MATH 130"))), sec("Science", pool)])
    res = generate_plan(cat, plan_of([]), ["p"])
    codes = {i.code for i in res.items if i.code}
    assert res.status != "failed_verification" and {"PHYS 118", "ASTR 100L"} <= codes and audit(cat, sorted(codes)).status == Status.SATISFIED


# ------------------------------------------------------------------ settling who gets a contested course
def test_two_pools_give_up_two_courses_at_once():
    """NC State German Studies: "Additional Literature" needs both literature courses, while the core pool and the advised electives each hold
    one and could use a third course instead. Moving any single course looks worse, so the audit has to free both together."""
    pool = ["COMP 421", "COMP 426", "COMP 431"]
    cat = cat_of([sec("Major", all_of(sel([{"codes": pool}], label="Core pool", min_credits=3),
                                      sel([{"codes": pool[:2]}], label="Additional Literature Requirement", min_credits=6))),
                  sec("Electives", sel([{"codes": pool + ["CHEM 101"]}], label="Advised Electives", min_credits=6))])
    assert audit(cat, [*pool, "CHEM 101"]).status == Status.SATISFIED
    assert audit(cat, [*pool[:2], "CHEM 101"]).status == Status.PARTIAL        # without the third course it really is short


def test_a_pool_gives_up_a_course_it_does_not_need():
    """NC State Psychology: the basic pool took a small course and then a big one that covers it alone, and never let the small one go."""
    cat = cat_of([sec("Science", all_of(sel([{"codes": ["ASTR 100L", "CHEM 101"]}], label="Basic science", min_credits=3),
                                        sel([{"codes": ["ASTR 100L"]}], label="Additional science", min_credits=1)))])
    assert audit(cat, ["ASTR 100L", "CHEM 101"]).status == Status.SATISFIED
    assert audit(cat, ["CHEM 101"]).status == Status.PARTIAL


def test_a_half_finished_option_claims_nothing_when_the_choice_may_be_met_by_approval():
    """UNC Jewish Studies: two courses of one listed language, or another language by approval. One course of a listed language must not be
    taken from the electives; once that option is finished it is."""
    lang = lambda *more: any_of(all_of(C("COMP 421"), C("COMP 426")), *more, label="Two language courses")
    approval = sel([{"by_approval": True, "description": "another language approved by the department"}], min_courses=2)
    electives = sel([{"subjects": ["COMP"]}], label="Two additional COMP courses", min_courses=2)
    cat = cat_of([sec("Core", all_of(electives)), sec("Language", lang(approval))])
    assert find(audit(cat, ["COMP 421", "COMP 431"]), "Two additional COMP courses").status == Status.SATISFIED
    assert find(audit(cat, ["COMP 421", "COMP 426", "COMP 431"]), "Two additional COMP courses").status == Status.PARTIAL
    strict = cat_of([sec("Core", all_of(electives)), sec("Language", lang())])
    assert find(audit(strict, ["COMP 421", "COMP 431"]), "Two additional COMP courses").status == Status.PARTIAL
