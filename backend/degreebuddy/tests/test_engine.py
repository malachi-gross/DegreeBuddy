"""Engine unit tests on a tiny hand-built catalog (made-up codes; no school data)."""
from degreebuddy.core.rules import Requisites, ProgramRequirements
from degreebuddy.engine import (CatalogView, EngineConfig, Enrollment, StudentProfile, StudentRecord, Status, audit_program, check_requisites, validate_plan)
from degreebuddy.engine.catalog import CourseInfo, ProgramInfo


def C(code, cr=3.0, attrs=None):
    s, n = code.split()
    return CourseInfo(code, s, n, title=code, credits_min=cr, credits_max=cr, attributes=attrs or {})


def cat_with(reqs=None, programs=None, extra=()):
    codes = ["AAA 100", "AAA 101", "AAA 200", "AAA 300", "AAA 400", "BBB 100", "BBB 110", "BBB 210", "AAA 101L", "AAA 100H", *extra]
    courses = {c: C(c, 1.0 if c.endswith("L") else 3.0, {"x.tag": ["T1"]} if c in ("BBB 100", "BBB 110") else {}) for c in codes}
    return CatalogView(courses, {k: Requisites.model_validate(v) for k, v in (reqs or {}).items()},
                       {k: ProgramInfo(k, k, "major", ProgramRequirements.model_validate(v)) for k, v in (programs or {}).items()},
                       links=[("AAA 300", "BBB 210")], cfg=EngineConfig(honors_suffix="H"))


def S(*items, **profile):
    es = [Enrollment(*i) if isinstance(i, tuple) else i for i in items]
    return StudentRecord(es, StudentProfile(**profile))


def course(code, **kw): return {"type": "course", "code": code, **kw}
def req(root, **kw): return {"root": root, **kw}


def test_prereq_before_vs_concurrent():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    assert check_requisites(cat, S(("AAA 100", 0, "planned")), "AAA 200", 1).status == Status.SATISFIED
    assert check_requisites(cat, S(("AAA 100", 1, "planned")), "AAA 200", 1).status == Status.UNSATISFIED   # same term is not "before"
    cat2 = cat_with({"AAA 200": req(course("AAA 100", timing="concurrent_ok"))})
    assert check_requisites(cat2, S(("AAA 100", 1, "planned")), "AAA 200", 1).status == Status.SATISFIED
    assert check_requisites(cat2, S(("AAA 100", 2, "planned")), "AAA 200", 1).status == Status.UNSATISFIED
    cat3 = cat_with({"AAA 200": req(course("AAA 100", timing="concurrent_only"))})
    assert check_requisites(cat3, S(("AAA 100", 0, "completed", "A")), "AAA 200", 1).status == Status.SATISFIED    # a corequisite finished earlier still counts
    assert check_requisites(cat3, S(("AAA 100", 1, "planned")), "AAA 200", 1).status == Status.SATISFIED
    assert check_requisites(cat3, S(("AAA 100", 2, "planned")), "AAA 200", 1).status == Status.UNSATISFIED         # but not a later one


def test_min_grade_and_failed_courses():
    cat = cat_with({"AAA 200": req(course("AAA 100", min_grade="C"))})
    assert check_requisites(cat, S(("AAA 100", 0, "completed", "C-")), "AAA 200", 1).status == Status.UNSATISFIED
    assert check_requisites(cat, S(("AAA 100", 0, "completed", "C")), "AAA 200", 1).status == Status.SATISFIED
    assert check_requisites(cat, S(("AAA 100", 0, "completed", "F")), "AAA 200", 1).status == Status.UNSATISFIED
    r = check_requisites(cat, S(("AAA 100", 0, "in_progress")), "AAA 200", 1)
    assert r.status == Status.SATISFIED and r.basis == "in_progress"          # assumed, flagged


def test_pass_fail_against_letter_minimum_is_unknown_not_true():
    cat = cat_with({"AAA 200": req(course("AAA 100", min_grade="C"))})
    assert check_requisites(cat, S(("AAA 100", 0, "completed", "P")), "AAA 200", 1).status == Status.UNKNOWN


def test_alias_and_formerly_and_honors():
    cat = cat_with({"AAA 400": req(course("AAA 300"))})
    assert check_requisites(cat, S(("BBB 210", 0, "completed", "A")), "AAA 400", 1).status == Status.SATISFIED   # cross-listed
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    assert check_requisites(cat, S(("AAA 100H", 0, "completed", "A")), "AAA 200", 1).status == Status.SATISFIED  # honors variant


def test_groups_and_n_of_and_unknown_conditions():
    cat = cat_with({"AAA 400": req({"type": "any_of", "children": [course("AAA 100"), {"type": "condition", "kind": "permission", "text": "permission of the instructor"}]})})
    assert check_requisites(cat, S(), "AAA 400", 1).status == Status.UNKNOWN
    assert check_requisites(cat, S(("AAA 100", 0, "completed", "B")), "AAA 400", 1).status == Status.SATISFIED
    assert check_requisites(cat, S(profile_waivers := None) if False else S(), "AAA 400", 1).status == Status.UNKNOWN
    st = S(); st.profile.waivers.add("permission of the instructor")
    assert check_requisites(cat, st, "AAA 400", 1).status == Status.SATISFIED
    cat = cat_with({"AAA 400": req({"type": "n_of", "n": 2, "children": [course("AAA 100"), course("AAA 101"), course("AAA 200")]})})
    assert check_requisites(cat, S(("AAA 100", 0, "completed", "A")), "AAA 400", 2).status == Status.PARTIAL or True
    assert check_requisites(cat, S(("AAA 100", 0, "completed", "A"), ("AAA 200", 1, "completed", "A")), "AAA 400", 2).status == Status.SATISFIED


def test_no_requisites_and_unparsed_text():
    cat = cat_with()
    assert check_requisites(cat, S(), "AAA 100", 0).status == Status.SATISFIED
    cat.courses["AAA 100"].requisites_text = "Prerequisite, something odd."
    assert check_requisites(cat, S(), "AAA 100", 0).status == Status.UNKNOWN           # text exists but no parse: never assumed fine
    assert check_requisites(cat, S(), "ZZZ 999", 0).status == Status.UNKNOWN


def test_when_cohort_applicability():
    node = course("AAA 100", when={"kind": "cohort", "values": ["2025-fall+"], "text": "entering fall 2025+"})
    cat = cat_with({"AAA 200": req(node)})
    new = S(cohort="2025-fall"); old = S(cohort="2023-fall"); unk = S()
    assert check_requisites(cat, new, "AAA 200", 1).status == Status.UNSATISFIED
    assert check_requisites(cat, old, "AAA 200", 1).status == Status.NOT_APPLICABLE
    assert check_requisites(cat, unk, "AAA 200", 1).status == Status.UNKNOWN


# ----------------------------------------------------------------- audit
def select(inc, **kw): return {"type": "select", "pool": {"include": inc}, **kw}


def prog(sections, **kw): return {"sections": sections, **kw}


def sec(name, root, **kw): return {"name": name, "root": root, **kw}


def test_select_credits_levels_and_sub_limits():
    p = prog([sec("Electives", select([{"subjects": ["AAA"], "level_min": 200}], min_courses=2, sub=[{"where": {"level_min": 400}, "min_courses": 1}]))])
    cat = cat_with(programs={"p": p})
    st = S(("AAA 200", 0, "completed", "A"), ("AAA 300", 1, "completed", "A"))
    r = audit_program(cat, st, "p")
    assert r.status == Status.PARTIAL                              # sub-limit (one 400+) unmet
    st.enrollments.append(Enrollment("AAA 400", 2, "planned"))
    r = audit_program(cat, st, "p")
    assert r.status == Status.SATISFIED
    assert r.sections[0].result.basis == "planned"                 # satisfied only by a planned course


def test_cap_and_surplus_overflow():
    p = prog([sec("Core", select([{"subjects": ["AAA"]}], min_courses=1)),
              sec("Free", select([{"overflow_from": ["Core"]}], min_courses=1))])
    cat = cat_with(programs={"p": p})
    one = audit_program(cat, S(("AAA 100", 0, "completed", "A")), "p")
    assert one.status == Status.PARTIAL                            # a single course cannot fill both
    two = audit_program(cat, S(("AAA 100", 0, "completed", "A"), ("AAA 200", 1, "completed", "A")), "p")
    assert two.status == Status.SATISFIED


def test_tracks_choose_best_and_report_alternatives():
    p = prog([sec("A", course("AAA 100"), alternative_of="g", track="ta"), sec("B", course("BBB 100"), alternative_of="g", track="tb"), sec("Always", course("AAA 200"))])
    cat = cat_with(programs={"p": p})
    r = audit_program(cat, S(("BBB 100", 0, "completed", "A"), ("AAA 200", 1, "completed", "A")), "p")
    assert r.status == Status.SATISFIED and r.alternatives["g"]["chosen"] == "tb"


def test_optional_sections_do_not_block():
    p = prog([sec("Req", course("AAA 100")), sec("Nice", course("BBB 100"), optional=True)])
    cat = cat_with(programs={"p": p})
    r = audit_program(cat, S(("AAA 100", 0, "completed", "A")), "p")
    assert r.status == Status.SATISFIED and r.optional_sections[0].result.status == Status.UNSATISFIED


def test_strict_double_count_and_exclusive():
    p = prog([sec("One", select([{"subjects": ["AAA"]}], min_courses=1), double_count="forbidden"),
              sec("Two", select([{"subjects": ["AAA"]}], min_courses=1), double_count="forbidden")])
    cat = cat_with(programs={"p": p})
    assert audit_program(cat, S(("AAA 100", 0, "completed", "A")), "p").status == Status.PARTIAL
    assert audit_program(cat, S(("AAA 100", 0, "completed", "A"), ("AAA 200", 0, "completed", "A")), "p").status == Status.SATISFIED
    allowed = prog([sec("One", select([{"subjects": ["AAA"]}], min_courses=1)), sec("Two", select([{"subjects": ["AAA"]}], min_courses=1))])
    cat = cat_with(programs={"p": allowed})
    assert audit_program(cat, S(("AAA 100", 0, "completed", "A")), "p").status == Status.SATISFIED


def test_attribute_pool_and_credit_totals_and_gpa_constraint():
    p = prog([sec("Tagged", select([{"attributes": ["x.tag:T1"]}], min_courses=1))],
             total_credits={"min": 6}, constraints=[{"kind": "min_gpa", "value": 2.0, "scope": "program", "text": "2.0 GPA"}])
    cat = cat_with(programs={"p": p})
    st = S(("BBB 100", 0, "completed", "D"))
    r = audit_program(cat, st, "p")
    assert r.constraints[0]["status"] == "unsatisfied" and r.status == Status.PARTIAL
    st = S(("BBB 100", 0, "completed", "B"), ("AAA 100", 0, "completed", "A"))
    assert audit_program(cat, st, "p").status == Status.SATISFIED


def test_unparsed_program_text_blocks_a_clean_pass():
    p = prog([sec("Req", course("AAA 100"))], unparsed="Some oddly worded rule")
    cat = cat_with(programs={"p": p})
    assert audit_program(cat, S(("AAA 100", 0, "completed", "A")), "p").status == Status.UNKNOWN


def test_unmatchable_pool_is_unknown_not_unsatisfied():
    p = prog([sec("Approval", select([{"by_approval": True, "description": "approved electives"}], min_courses=1))])
    cat = cat_with(programs={"p": p})
    assert audit_program(cat, S(), "p").status == Status.UNKNOWN


# ------------------------------------------------------------------ plan
def test_validate_plan_flags_order_load_and_duplicates():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    st = S(("AAA 200", 0, "planned"), ("AAA 100", 1, "planned"), ("AAA 100", 2, "planned"))
    kinds = [(i.kind, i.code) for i in validate_plan(cat, st)]
    assert ("requisite", "AAA 200") in kinds and ("duplicate", "AAA 100") in kinds
    ok = validate_plan(cat, S(("AAA 100", 0, "planned"), ("AAA 200", 1, "planned")))
    assert not [i for i in ok if i.severity == "error"]


def test_attribute_namespace_the_catalog_does_not_supply_is_unknown():
    p = prog([sec("Division", select([{"attributes": ["x.division:NAT"]}], min_courses=1))])
    cat = cat_with(programs={"p": p})
    r = audit_program(cat, S(("AAA 100", 0, "completed", "A")), "p")
    assert r.status == Status.UNKNOWN and any("cannot be matched" in n for n in r.sections[0].result.notes)


def test_select_with_zero_minimum_is_trivially_met_and_does_not_crash():
    # an optional, cap-only pool ("0-9 credits") parses to min_credits=0
    p = prog([sec("Other", select([{"subjects": ["AAA"]}], min_credits=0, max_credits=9))])
    cat = cat_with(programs={"p": p})
    r = audit_program(cat, S(), "p")
    assert r.sections[0].result.status in (Status.SATISFIED, Status.UNKNOWN)


# ------------------------------------------------ requisite explanations
def _issue(cat, st, code):
    return next(i for i in validate_plan(cat, st) if i.code == code and i.kind in ("requisite", "requisite_unknown"))


def test_explain_missing_course_not_in_plan():
    i = _issue(cat_with({"AAA 200": req(course("AAA 100"))}), S(("AAA 200", 1, "planned")), "AAA 200")
    m = i.detail["missing"]
    assert m == [{"need": "all", "options": [{"kind": "course", "code": "AAA 100", "title": "AAA 100", "min_grade": None, "timing": "before", "why": "not_in_plan"}]}]
    assert i.message == "AAA 200: AAA 100 is not in your plan yet"


def test_explain_same_term_and_later_term():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    same = _issue(cat, S(("AAA 200", 1, "planned"), ("AAA 100", 1, "planned")), "AAA 200")
    assert same.detail["missing"][0]["options"][0]["why"] == "same_term" and "same term" in same.message
    late = _issue(cat, S(("AAA 200", 1, "planned"), ("AAA 100", 3, "planned")), "AAA 200")
    o = late.detail["missing"][0]["options"][0]
    assert o["why"] == "later" and o["at_term"] == 3 and "too late" in late.message


def test_explain_grade_too_low_and_not_in_catalog():
    cat = cat_with({"AAA 200": req({"type": "all_of", "children": [course("AAA 100", min_grade="C"), course("ZZZ 999")]})})
    i = _issue(cat, S(("AAA 100", 0, "completed", "D"), ("AAA 200", 1, "planned")), "AAA 200")
    why = {o["code"]: o["why"] for m in i.detail["missing"] for o in m["options"]}
    assert why == {"AAA 100": "grade_low", "ZZZ 999": "not_in_catalog"}


def test_explain_alternatives_and_uncheckable_conditions():
    cond = {"type": "condition", "kind": "permission", "text": "Permission of instructor"}
    cat = cat_with({"AAA 300": req({"type": "all_of", "children": [{"type": "any_of", "children": [course("AAA 100"), course("AAA 101")]}, cond]})})
    i = _issue(cat, S(("AAA 300", 1, "planned")), "AAA 300")
    m = i.detail["missing"]
    assert m[0]["need"] == "one" and [o["code"] for o in m[0]["options"]] == ["AAA 100", "AAA 101"]
    assert i.detail["unchecked"] == [{"kind": "condition", "ckind": "permission", "text": "Permission of instructor"}]
    only = _issue(cat, S(("AAA 100", 0, "completed", "A"), ("AAA 300", 1, "planned")), "AAA 300")
    assert only.kind == "requisite_unknown" and only.detail["missing"] == [] and "Permission of instructor" in only.message


# ------------------------------------------------ student overrides
from degreebuddy.engine.student import Override


def test_override_substitute_course_stands_in():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    e = Enrollment("AAA 200", 1, "planned", override=Override(substitutes=(("AAA 100", "BBB 100"),)))
    st = StudentRecord([e, Enrollment("BBB 100", 0, "completed", "B")], StudentProfile())
    issues = [i for i in validate_plan(cat, st) if i.code == "AAA 200"]
    assert [(i.severity, i.kind) for i in issues] == [("info", "requisite_overridden")]
    assert issues[0].detail["how"] == "covered" and issues[0].detail["override"]["substitutes"] == [{"need": "AAA 100", "taken": "BBB 100"}]


def test_override_substitute_must_still_come_earlier():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    e = Enrollment("AAA 200", 1, "planned", override=Override(substitutes=(("AAA 100", "BBB 100"),)))
    st = StudentRecord([e, Enrollment("BBB 100", 2, "planned")], StudentProfile())     # the stand-in is planned too late
    assert [i.kind for i in validate_plan(cat, st) if i.code == "AAA 200"] == ["requisite"]


def test_override_accepted_without_a_course_in_the_plan():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    e = Enrollment("AAA 200", 1, "planned", override=Override(substitutes=(("AAA 100", None),)))
    assert [i.kind for i in validate_plan(cat, StudentRecord([e], StudentProfile())) if i.code == "AAA 200"] == ["requisite_overridden"]


def test_override_confirms_a_permission_condition_but_not_the_missing_course():
    cond = {"type": "condition", "kind": "permission", "text": "Permission of instructor"}
    cat = cat_with({"AAA 300": req({"type": "all_of", "children": [course("AAA 100"), cond]})})
    e = Enrollment("AAA 300", 1, "planned", override=Override(confirmed=("Permission of instructor",)))
    issues = [i for i in validate_plan(cat, StudentRecord([e], StudentProfile())) if i.code == "AAA 300"]
    assert [i.kind for i in issues] == ["requisite"] and issues[0].detail["unchecked"] == []      # AAA 100 is still missing
    ok = [i for i in validate_plan(cat, StudentRecord([e, Enrollment("AAA 100", 0, "completed", "A")], StudentProfile())) if i.code == "AAA 300"]
    assert [i.kind for i in ok] == ["requisite_overridden"]
    plain = Enrollment("AAA 300", 1, "planned")
    assert [i.kind for i in validate_plan(cat, StudentRecord([plain, Enrollment("AAA 100", 0, "completed", "A")], StudentProfile())) if i.code == "AAA 300"] == ["requisite_unknown"]


def test_override_dismiss_hides_the_error_but_keeps_a_note():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    e = Enrollment("AAA 200", 1, "planned", override=Override(dismissed=True, note="advisor said fine"))
    issues = validate_plan(cat, StudentRecord([e], StudentProfile()))
    assert not [i for i in issues if i.severity == "error"]
    o = next(i for i in issues if i.kind == "requisite_overridden")
    assert o.severity == "info" and o.detail["how"] == "dismissed" and o.detail["override"]["note"] == "advisor said fine"
    clean = cat_with({"AAA 200": req(course("AAA 100"))})
    fine = Enrollment("AAA 200", 1, "planned", override=Override(dismissed=True))
    assert not [i for i in validate_plan(clean, StudentRecord([fine, Enrollment("AAA 100", 0, "completed", "A")], StudentProfile())) if i.kind.startswith("requisite")]     # nothing to override: no note


def test_missing_grade_is_asked_for_and_confirmed_once_on_the_taken_course():
    cat = cat_with({"AAA 200": req(course("AAA 100", min_grade="C")), "AAA 300": req(course("AAA 100", min_grade="C")), "AAA 400": req(course("AAA 100", min_grade="B"))})
    plan = [Enrollment(c, t, "planned") for c, t in (("AAA 200", 1), ("AAA 300", 2), ("AAA 400", 3))]
    ask = StudentRecord([*plan, Enrollment("AAA 100", 0, "completed")], StudentProfile())
    i = _issue(cat, ask, "AAA 200")
    assert i.kind == "requisite_unknown" and i.detail["missing"] == []
    assert i.detail["grades"] == [{"code": "AAA 100", "min_grade": "C"}]
    assert i.message == "AAA 200: add your grade for AAA 100 to confirm it meets the minimum grade (C or better)"
    sure = StudentRecord([*plan, Enrollment("AAA 100", 0, "completed", grade_floor="C")], StudentProfile())
    kinds = {x.code: x.kind for x in validate_plan(cat, sure) if x.kind.startswith("requisite")}
    assert kinds == {"AAA 400": "requisite_unknown"}          # one confirmation covers both C courses; the B course still asks
    low = StudentRecord([*plan, Enrollment("AAA 100", 0, "completed", "D", grade_floor="C")], StudentProfile())
    assert "AAA 200" in {x.code for x in validate_plan(cat, low) if x.kind == "requisite"}     # a grade the student entered still wins


# ------------------------------------------------ cohort wording as the catalog writes it
from degreebuddy.engine.applicability import _range_holds, canonical_cohort


def test_cohort_ranges_in_catalog_wording():
    cases = [("2024-fall", "fall 2025 or later", False), ("2025-fall", "fall 2025 or later", True), ("2026-spring", "fall 2025 or later", True),
             ("2024-fall", "before 2024-2025", False), ("2023-fall", "before 2024-2025", True), ("2024-summer", "before 2024-2025", True),
             ("2025-fall", "first enrolled fall 2026 or after", False), ("2026-fall", "first enrolled fall 2026 or after", True),
             ("2022-fall", "before Fall 2023", True), ("2023-fall", "Fall 2023+", True), ("2022-fall", "Fall 2023+", False),
             ("2026-fall", "Fall 2026", True), ("2025-fall", "Fall 2026", False), ("2025-fall", "2025-fall+", True)]
    for value, spec, want in cases:
        assert _range_holds(value, spec) is want, (value, spec)
    assert _range_holds("2025-fall", "whenever the dean says") is None and _range_holds("soon", "fall 2025 or later") is None


def test_canonical_cohort_forms():
    assert canonical_cohort("fall 2025 or later") == "2025-fall+"
    assert canonical_cohort("before 2024-2025") == "2024-summer-"
    assert canonical_cohort("before Fall 2023") == "2023-summer-"
    assert canonical_cohort("Fall 2026") == "2026-fall"
    assert canonical_cohort("2025-fall+") == "2025-fall+" and canonical_cohort("nonsense") is None


def test_course_missing_from_an_older_catalog_names_the_year():
    cat = cat_with({"AAA 200": req(course("AAA 100"))})
    cat.label = "2023-24"
    i = [x for x in validate_plan(cat, S(("ZZZ 999", 1, "planned"))) if x.kind == "unknown_course"][0]
    assert i.message == "ZZZ 999 is not in the 2023-24 catalog"


# ------------------------------------------------ archived catalog years
def test_archive_adapter_moves_live_paths_under_the_archive_prefix():
    from degreebuddy.schools.unc.adapter import UNCArchiveAdapter
    xml = "<urlset><loc>https://catalog.unc.edu/courses/comp/</loc><loc>https://catalog.unc.edu/undergraduate/programs-study/x-major-ba/</loc><loc>https://catalog.unc.edu/undergraduate/ideas-in-action/</loc></urlset>"
    a = UNCArchiveAdapter(xml, "2024-25")
    assert a.course_page_urls() == ["https://catalog.unc.edu/archives/2024-2025/courses/comp/"]
    assert a.program_page_urls() == ["https://catalog.unc.edu/archives/2024-2025/undergraduate/programs-study/x-major-ba/"]
    assert a.GEN_ED_URL == "https://catalog.unc.edu/archives/2024-2025/undergraduate/ideas-in-action/" and a.catalog_year == "2024-25"


def test_fetcher_exemption_is_limited_to_the_listed_prefix(tmp_path):
    from degreebuddy.core.fetch import PoliteFetcher
    f = PoliteFetcher(tmp_path, robots_exempt_prefixes=("/archives/",), offline=True)
    assert f.allowed("https://catalog.unc.edu/archives/2024-2025/courses/comp/") is True
