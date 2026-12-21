"""Published UNC sample plans should be feasible under the parsed requisites.

Fixture = real catalog sample plans (only rows naming specific courses; first option of 'A or B') and requisites parsed by
Sonnet subagents. It measures engine/parse consistency, not human-verified correctness. Plans are per YEAR, so each course
is placed in the earliest of that year's two terms where its requisites hold.
"""
import json
from pathlib import Path
import pytest
from degreebuddy.core.rules import Requisites
from degreebuddy.engine import CatalogView, EngineConfig, Enrollment, StudentProfile, StudentRecord, Status, check_requisites, validate_plan
from degreebuddy.engine.catalog import CourseInfo

FX = json.loads((Path(__file__).parent / "fixtures" / "sample_plans.json").read_text())


def catalog():
    courses = {}
    for code, d in FX["courses"].items():
        s, n = code.split()
        courses[code] = CourseInfo(code, s, n, credits_min=d["credits"], credits_max=d["credits"], requisites_text=d["text"])
    return CatalogView(courses, {c: Requisites.model_validate(r) for c, r in FX["requisites"].items()}, {}, cfg=EngineConfig(honors_suffix="H"))


def place(cat, plan, start):
    st = StudentRecord(list(start), StudentProfile(cohort="2025-fall"))
    pending, failed = [(y, c) for y, c in plan if cat.info(c)], []
    progress = True
    while pending and progress:
        progress, rest = False, []
        for y, c in pending:
            for t in (2 * y, 2 * y + 1):
                if check_requisites(cat, st, c, t).status == Status.SATISFIED:
                    st.enrollments.append(Enrollment(c, t, "planned")); progress = True; break
            else:
                rest.append((y, c))
        pending = rest
    return st, pending


PLACEMENT = [Enrollment("MATH 110", -1, "completed", source="by_exam"), Enrollment("MATH 130", -1, "completed", source="by_exam")]


@pytest.mark.parametrize("slug", sorted(FX["plans"]))
def test_published_plan_is_feasible_with_calculus_placement(slug):
    cat = catalog()
    st, unplaced = place(cat, FX["plans"][slug], PLACEMENT)
    assert not unplaced, f"could not place {unplaced}"
    assert not [i for i in validate_plan(cat, st) if i.severity == "error"]


@pytest.mark.parametrize("slug", sorted(FX["plans"]))
def test_without_placement_the_same_plan_is_flagged_not_waved_through(slug):
    cat = catalog()
    st, unplaced = place(cat, FX["plans"][slug], [])
    assert unplaced, "first-year calculus-track courses must not pass without MATH 110/130 credit"
