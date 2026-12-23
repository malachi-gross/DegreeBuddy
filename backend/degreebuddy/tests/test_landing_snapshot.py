"""The landing page's sample plans: sound on their own terms, and the committed page data matches them."""
import json
import pytest
from degreebuddy.schools import all_schools
from degreebuddy.tools.landing_snapshot import OUT, course_codes, plan_shape_problems, prerequisite_routes, route_lanes, runs_in, short_title_ok

SCHOOLS = [c for c in all_schools() if c.sample_info]


@pytest.mark.parametrize("cfg", SCHOOLS, ids=lambda c: c.slug)
def test_each_course_covers_one_requirement(cfg):
    assert plan_shape_problems(cfg.sample_plan, cfg.sample_info) == []


def test_shape_problems_are_caught():
    plan = [[("A 1", "x", 0), ("B 1", "y", 0)]] * 2 + [[]] * 6
    got = plan_shape_problems(plan, {"covers": {"one": ("A 1",), "two": ("A 1", "C 1")}})
    assert "A 1 is planned twice" in got and "A 1 covers two requirements" in got
    assert "C 1 covers a requirement but is not in the plan" in got and any(g.startswith("B 1 (0)") for g in got)


def test_short_titles_may_only_drop_words():
    assert short_title_ok("Intro to Programming", "Introduction to Programming")
    assert not short_title_ok("Compilers", "Introduction to Internet of Things (IoT) Systems")


def test_season_comes_from_history():
    seen = {"label": "sometimes", "text": "Ran in 2 of the last 5 falls and 5 of the last 5 springs"}
    assert runs_in(seen, "spring") and not runs_in(seen, "fall") and runs_in(None, "fall")


def test_committed_page_data_matches_the_packs():
    page = {s["slug"]: s for s in json.loads(OUT.read_text())}
    assert set(page) == {c.slug for c in SCHOOLS}, "run python -m degreebuddy.tools.landing_snapshot"
    for cfg in SCHOOLS:
        got = page[cfg.slug]
        assert got["theme"] == cfg.theme and got["assumes"] == cfg.sample_info["assumes"], cfg.slug
        assert [[c[:3] for c in t] for t in got["terms"]] == [[list(c) for c in t] for t in cfg.sample_plan], cfg.slug


def test_routes_follow_prerequisites():
    rule = {"type": "all_of", "children": [{"type": "course", "code": "A 1"}, {"type": "any_of", "children": [{"type": "course", "code": "B 1"}, {"type": "course", "code": "Z 9"}]}]}
    terms = [["A 1"], ["B 1", "X 1"], ["C 1"]]
    routes = prerequisite_routes(terms, {"B 1": {"A 1"}, "C 1": course_codes(rule), "X 1": {"C 1"}})
    assert routes == [["A 1", "B 1"], ["B 1", "C 1"]]                 # A to C runs through B; Z is not planned; X comes before C
    lanes = route_lanes(terms, routes)
    assert set(lanes) == {"A 1", "B 1", "X 1", "C 1"} and lanes["B 1"] != lanes["X 1"] and lanes == route_lanes(terms, routes)


def test_committed_routes_run_forward_and_never_share_a_spot():
    for s in json.loads(OUT.read_text()):
        term = {c[0]: i for i, t in enumerate(s["terms"]) for c in t if c[0]}
        assert s["routes"] and all(term[a] < term[b] for a, b in s["routes"]), s["slug"]
        spots = [(term[c], lane) for c, lane in s["lanes"].items()]
        assert set(s["lanes"]) == set(term) and len(set(spots)) == len(spots), s["slug"]
