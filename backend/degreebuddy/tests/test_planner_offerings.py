"""Auto-plan follows offering history (ROADMAP section 5): no-record courses are not scheduled, seasonal courses stay in season,
rare and new courses are avoided when something else will do, and a published schedule beats history."""
import pytest
pytest.importorskip("ortools")
from degreebuddy.offerings import compute_pattern
from degreebuddy.planner import PlanOptions, generate_plan
from degreebuddy.tests.test_planner import C, sec, sel, cat_of, student

COVERED = [f"{y}-{s}" for y in range(2021, 2027) for s in ("fall", "spring")][1:-1]       # 2021-spring .. 2026-spring
FALLS = {t for t in COVERED if t.endswith("fall")}
SPRINGS = {t for t in COVERED if t.endswith("spring")}


def with_history(cat, history: dict[str, set[str]]):
    cat.offerings = {c: compute_pattern(c, ts, COVERED) for c, ts in history.items()}
    return cat


def key(term: int) -> str:
    """Ordinal -> term code for a 2026-fall entry on the default calendar (fall, spring, summer, then the next year)."""
    n, k = divmod(term, 3)
    return [f"{2026 + n}-fall", f"{2027 + n}-spring", f"{2027 + n}-summer"][k]


def season(res, code):
    return key(next(i.term for i in res.items if i.code == code)).split("-")[1]


CODES = ["AAA 100", "AAA 200", "BBB 100", "BBB 200", "CCC 100"]
ALWAYS = FALLS | SPRINGS


def test_a_course_with_no_recent_record_is_not_scheduled_when_another_will_do():
    prog = {"p": {"sections": [sec("Pick one", sel([{"codes": ["BBB 100", "BBB 200"]}], min_courses=1))]}}
    cat = with_history(cat_of(CODES, {}, prog), {"BBB 100": set(), "BBB 200": ALWAYS})
    res = generate_plan(cat, student(), ["p"])
    codes = {i.code for i in res.items if i.code}
    assert "BBB 200" in codes and "BBB 100" not in codes


def test_a_required_course_with_no_record_is_reported_not_silently_dropped():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("BBB 100")]})]}}
    cat = with_history(cat_of(CODES, {}, prog), {"AAA 100": ALWAYS, "BBB 100": set()})
    res = generate_plan(cat, student(), ["p"])
    assert "BBB 100" not in {i.code for i in res.items}
    assert any(s["code"] == "BBB 100" and "no sections" in s["reason"] for s in res.skipped)


def test_a_course_the_student_placed_themselves_is_kept_even_with_no_record():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("BBB 100")]})]}}
    cat = with_history(cat_of(CODES, {}, prog), {"AAA 100": ALWAYS, "BBB 100": set()})
    res = generate_plan(cat, student(("BBB 100", 2, "planned", None)), ["p"])
    assert not res.skipped and not any(i.code == "BBB 100" for i in res.items)        # it stays where the student put it (not re-planned)
    assert res.status in ("ok", "verified_with_gaps")


def test_fall_only_and_spring_only_courses_stay_in_season():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 200"), C("BBB 100"), C("BBB 200")]})]}}
    cat = with_history(cat_of(CODES, {}, prog), {"AAA 100": FALLS, "AAA 200": SPRINGS, "BBB 100": FALLS, "BBB 200": SPRINGS})
    for load in ("balanced", "fast"):
        res = generate_plan(cat, student(), ["p"], PlanOptions(load=load, summers="use"))
        assert res.status in ("ok", "verified_with_gaps"), res.message
        assert season(res, "AAA 100") == "fall" and season(res, "BBB 100") == "fall"
        assert season(res, "AAA 200") == "spring" and season(res, "BBB 200") == "spring"


def test_rare_and_new_are_avoided_when_there_is_a_choice_and_noted_when_there_is_not():
    prog = {"p": {"sections": [sec("Pick one", sel([{"codes": ["AAA 100", "BBB 100"]}], min_courses=1))]}}
    hist = {"AAA 100": {"2023-fall"}, "BBB 100": ALWAYS}                          # AAA 100 ran once, long ago: rare
    cat = with_history(cat_of(CODES, {}, prog), hist)
    res = generate_plan(cat, student(), ["p"])
    codes = {i.code for i in res.items if i.code}
    assert "BBB 100" in codes and "AAA 100" not in codes and not res.offering_notes
    only = {"p": {"sections": [sec("Core", C("AAA 100"))]}}
    res = generate_plan(with_history(cat_of(CODES, {}, only), hist), student(), ["p"])
    assert [n["code"] for n in res.offering_notes] == ["AAA 100"] and res.offering_notes[0]["label"] == "rare"
    assert "backup" in res.offering_notes[0]["text"] and "will" not in res.offering_notes[0]["text"].lower().replace("will not", "")


def test_a_published_schedule_beats_history():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("BBB 100")]})]}}
    cat = with_history(cat_of(CODES, {}, prog), {"AAA 100": ALWAYS, "BBB 100": FALLS})
    cat.announced = {"BBB 100": {"2027-spring"}}                  # the school lists BBB 100 in Spring 2027 despite its fall-only history
    cat.announced_terms = {"2027-spring"}
    res = generate_plan(cat, student(), ["p"], PlanOptions(load="light"))
    assert res.status in ("ok", "verified_with_gaps"), res.message
    assert all(key(i.term) != "2027-spring" or i.code != "AAA 100" for i in res.items)    # AAA 100 is not in the published Spring 2027 schedule
    cat2 = with_history(cat_of(CODES, {}, prog), {"AAA 100": ALWAYS, "BBB 100": set()})
    cat2.announced = {"BBB 100": {"2026-fall"}}
    cat2.announced_terms = {"2026-fall"}
    res2 = generate_plan(cat2, student(), ["p"])
    assert key(next(i.term for i in res2.items if i.code == "BBB 100")) == "2026-fall" and not res2.skipped                    # announced, so "no record" no longer blocks it


def test_off_switch_and_missing_history_change_nothing():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("BBB 100")]})]}}
    plain = generate_plan(cat_of(CODES, {}, prog), student(), ["p"])
    cat = with_history(cat_of(CODES, {}, prog), {"AAA 100": ALWAYS, "BBB 100": set()})
    off = generate_plan(cat, student(), ["p"], PlanOptions(use_offerings=False))
    assert {i.code for i in plain.items} == {i.code for i in off.items} and not off.skipped
    assert not plain.offering_notes
    assert not any("Offering history" in a for a in plain.assumptions)
    assert any("Offering history" in a for a in generate_plan(cat, student(), ["p"]).assumptions)
