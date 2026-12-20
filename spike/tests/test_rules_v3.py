"""Each test encodes a real UNC catalog gap reported by the v2 parse agents. Run: python3 tests/test_rules_v3.py"""
import sys; sys.path.insert(0, ".")
from core.rules import *

def F(**k): return Filter(**k)
def sel(inc, exc=(), **k): return SelectNode(pool=Selector(include=inc, exclude=list(exc)), **k)
ok = []
def case(name, fn): fn(); ok.append(name)

# Biology: union of per-subject rules with exceptions
case("union pool + exceptions", lambda: sel(
    [F(subjects=["ASTR"], level_min=100), F(subjects=["BIOL"], level_min=102), F(subjects=["MATH"], level_min=111), F(subjects=["STOR"], level_min=152)],
    [F(codes=["BIOL 213"]), F(codes=["MATH 129P"])], min_credits=3))
# Business: outside one school, excluding gen-ed attributed courses
case("outside-school pool", lambda: sel([F(any_course=True)], [F(subjects=["BUSI"]), F(attributes=["unc.gen_ed:*"])], min_credits=15))
# Business: 300-level cap inside a pool; Biology: at least two 400+ and two with lab
case("sub limits", lambda: sel([F(subjects=["BUSI"], level_min=300)], min_credits=18, sub=[SubLimit(where=F(level_min=300, level_max=399), max_credits=6), SubLimit(where=F(level_min=400), min_courses=2)]))
# CS: lecture+lab pairings count as one pick; "three or more credit" courses
case("bundles", lambda: sel([F(bundles=[["ASTR 100", "ASTR 100L"], ["BIOL 101", "BIOL 101L"]])], min_courses=2, min_credits=8))
case("credit-per-course filter", lambda: sel([F(subjects=["COMP"], level_min=420, credits_min=3)], [F(codes=["COMP 495"])], min_courses=5))
# Math: either/or tracks; Economics: credit ranges
def tracks():
    c = CourseNode(code="MATH 231")
    ProgramRequirements(sections=[Section(name="B.S.", root=c, alternative_of="track"), Section(name="Applied Option", root=c, alternative_of="track")],
                        total_credits=CreditRange(min=30, max=31))
case("alternative tracks + credit range", tracks)
# Econ: mutual exclusion; substitution; ordering; credit source; cohort-dependent
def constraints():
    ProgramRequirements(sections=[Section(name="x", root=CourseNode(code="ECON 101"))], constraints=[
        Constraint(kind="mutually_exclusive", codes=["ECON 470", "ECON 570"], text="no credit for both"),
        Constraint(kind="substitution", codes=["MATH 381", "STOR 215"], text="statistics majors may substitute", when=Applicability(kind="program", values=["statistics-analytics"], text="current or former major")),
        Constraint(kind="course_order", codes=["BUSI 411", "BUSI 412"], text="411 before 412"),
        Constraint(kind="credit_source", sources=["transfer"], text="may be met with transfer credit but not by-exam credit"),
        Constraint(kind="max_credits_in_scope", scope="overall", value=45, text="up to 45 hours in the subject")])
case("constraints", constraints)
# Gen-ed: reduction by major, cohort-specific rule, proficiency/activity conditions
def genEd():
    n = sel([F(attributes=["unc.gen_ed:FC-PAST"])], min_courses=1, when=Applicability(kind="cohort", values=["2025-fall+"], text="starting fall 2025 or after"))
    ConditionNode(kind="proficiency", text="Global Language through level 3")
    ConditionNode(kind="activity", text="8 campus life events from four categories", value=8)
    NOfNode(n=6, children=[CourseNode(code="PSYC 101"), CourseNode(code="HIST 128")] * 3, when=Applicability(kind="program", values=["nursing-major-bsn"], text="reduced for some majors"))
case("gen-ed shapes", genEd)
# Requisites: advisory is separate from requirement; permission alternative
case("requisite advisory + permission", lambda: Requisites(root=GroupNode(type="any_of", children=[CourseNode(code="PHYS 105"), ConditionNode(kind="permission", text="permission of instructor")]),
      advisories=[Advisory(text="programming experience helpful", codes=["COMP 110"])]))
# Must still reject malformed input
def rejects(fn):
    try: fn()
    except Exception: return True
    raise AssertionError("not rejected")
case("rejects empty filter", lambda: rejects(lambda: F()))
case("rejects bad attr", lambda: rejects(lambda: F(attributes=["FC-PAST"])))
case("rejects lone track", lambda: rejects(lambda: ProgramRequirements(sections=[Section(name="a", root=CourseNode(code="MATH 231"), alternative_of="t")])))
case("rejects 1-course bundle", lambda: rejects(lambda: F(bundles=[["MATH 231"]])))
case("rejects select w/o amount", lambda: rejects(lambda: SelectNode(pool=Selector(include=[F(any_course=True)]))))

# ---------------- v3.1 (second-round gaps) ----------------
def tracks_multi():  # Math: each track has Core + Additional headers
    c = CourseNode(code="MATH 231")
    ProgramRequirements(sections=[Section(name="B.S. Core", root=c, alternative_of="deg", track="B.S."), Section(name="B.S. Additional", root=c, alternative_of="deg", track="B.S."),
                                  Section(name="Applied Core", root=c, alternative_of="deg", track="Applied")])
case("v3.1 multi-section tracks", tracks_multi)
case("v3.1 same track twice is rejected", lambda: rejects(lambda: ProgramRequirements(sections=[Section(name="a", root=CourseNode(code="MATH 231"), alternative_of="d", track="X"), Section(name="b", root=CourseNode(code="MATH 231"), alternative_of="d", track="X")])))
case("v3.1 union where + exclude in sub limit", lambda: sel([F(subjects=["BIOL"])], min_courses=5, sub=[SubLimit(where=[F(subjects=["BIOL"], level_min=401), F(codes=["BIOL 395"])], exclude=[F(codes=["BIOL 501", "BIOL 692H"])], min_courses=2)]))
case("v3.1 lab suffix filter + except", lambda: sel([F(subjects=["BIOL"], suffixes=["L"])], [F(codes=["BIOL 253", "BIOL 253L"])], min_courses=2))
case("v3.1 overflow pool (extra core counts as elective)", lambda: sel([F(subjects=["BIOL"], level_min=200), F(overflow_from=["Fundamentals Core"])], min_courses=4))
case("v3.1 by-approval pool member", lambda: sel([F(codes=["BMME 590"], by_approval=True), F(subjects=["BUSI"])], min_credits=9))
case("v3.1 cohort-limited filter", lambda: sel([F(codes=["BIOL 395"], when=Applicability(kind="cohort", values=["2022-fall+"], text="entering Fall 2022 or later"))], min_courses=1))
case("v3.1 'additional' exclusive + legacy code", lambda: (sel([F(subjects=["MATH"], level_min=521)], min_courses=3, exclusive=True), CourseNode(code="MATH 347", formerly=["MATH 547"])))
def section_rules():
    n = Section(name="Interdisciplinary", root=sel([F(attributes=["unc.gen_ed:INTERDISCI"])], min_courses=1), when=Applicability(kind="cohort", values=["2025-fall+"], text="fall 2025 or later"),
                exempt_if=Applicability(kind="other", text="varsity athletes"))
    ProgramRequirements(sections=[n], constraints=[
        Constraint(kind="no_double_count", sections=["Interdisciplinary", "Focus Capacities"], text="a course may fulfil only one Focus Capacity"),
        Constraint(kind="max_sections", sections=["AOE 1", "AOE 2", "AOE 3"], value=2, text="at most two Areas of Emphasis"),
        Constraint(kind="program_sub_limit", limits=[SubLimit(where=F(subjects=["BIOL"], level_min=401), min_courses=2), SubLimit(where=F(subjects=["BIOL"], suffixes=["L"]), min_courses=2)], text="at least two 400+ and two lab courses in the major, core included"),
        Constraint(kind="time_window", value=2, text="first academic year (two semesters)", sections=["Interdisciplinary"]),
        Constraint(kind="grade_policy", text="Pass/Low Pass/Fail not allowed"),
        Constraint(kind="enrollment", text="continuous enrollment required")])
case("v3.1 section when/exempt + section-scoped constraints", section_rules)
case("v3.1 graduation-term applicability", lambda: Applicability(kind="graduation_term", values=["before 2027"], text="graduating before fall 2027"))
case("v3.1 conditional amount via alternatives", lambda: GroupNode(type="any_of", children=[sel([F(subjects=["BUSI"])], min_credits=18, when=Applicability(kind="course_taken", values=["ECON 410"], text="taking ECON 410")), sel([F(subjects=["BUSI"])], min_credits=19.5, when=Applicability(kind="other", text="otherwise"))]))
print(len(ok), "tests passed:", *ok, sep="\n  ")
