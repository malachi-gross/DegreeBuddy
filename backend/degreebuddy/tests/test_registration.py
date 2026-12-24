"""Registration day: the order to register in, and the saved taps."""
import pytest
pytest.importorskip("ortools")
from degreebuddy.planner.registration import build_items, dependents, summary
from degreebuddy.tests.test_planner import C, cat_of, sec, student
from degreebuddy.tests.test_api_student import E, client_and_ids, test_unpublished_editions_are_not_served  # noqa: F401  (fixture)

CODES = ["AAA 100", "AAA 200", "BBB 100", "CCC 100", "DDD 100"]
REQS = {"AAA 200": {"root": C("AAA 100")}}


def plan(*pairs): return student(*[(c, t, "planned", None) for c, t in pairs])


def test_the_course_nothing_can_replace_and_others_need_comes_first():
    prog = {"p": {"sections": [sec("Core", {"type": "all_of", "children": [C("AAA 100"), C("AAA 200")]}),
                               sec("Pick", {"type": "any_of", "children": [C("BBB 100"), C("CCC 100"), C("DDD 100")]})]}}
    cat = cat_of(CODES, REQS, prog)
    st = plan(("AAA 100", 0), ("BBB 100", 0), ("AAA 200", 1))
    items = build_items(cat, st, ["p"], 0)
    assert [i["code"] for i in items] == ["AAA 100", "BBB 100"]
    first, second = items
    assert first["label"] == "critical" and first["dependents"] == ["AAA 200"] and "AAA 200 needs it first" in first["reason"]
    assert second["label"] == "flexible" and second["options"] >= 1
    assert all(i["status"] == "todo" for i in items)


def test_dependents_ignore_courses_that_do_not_need_it():
    cat = cat_of(CODES, REQS, {"p": {"sections": [sec("Core", C("AAA 100"))]}})
    assert dependents(cat, plan(("AAA 100", 0), ("AAA 200", 1), ("BBB 100", 1)), "AAA 100") == ["AAA 200"]
    assert dependents(cat, plan(("AAA 100", 0), ("BBB 100", 1)), "AAA 100") == []


def test_summary_reports_what_happened():
    items = [{"code": "A", "status": "registered"}, {"code": "B", "status": "swapped", "swapped_to": "C"}, {"code": "C", "status": "todo"}, {"code": "D", "status": "full"}]
    s = summary(items)
    assert not s["done"] and s["registered"] == ["A"] and s["swapped"] == [{"from": "B", "to": "C"}] and s["remaining"] == ["C"]
    items[2]["status"] = "registered"; items[3]["status"] = "dropped"
    s = summary(items)
    assert s["done"] and s["unresolved"] == ["D"]


H = {"X-DegreeBuddy-CSRF": "1"}


def test_a_registration_day_end_to_end(client_and_ids):
    c, eid = client_and_ids
    st = {"enrollments": [E("COMP 110", 0), E("MATH 100", 0), E("COMP 210", 1)], "profile": {"cohort": "2026-spring"}}
    body = {"student": st, "programs": ["cs-major"], "term": 0}
    assert c.post(f"/editions/{eid}/registration", json=body).status_code == 403          # CSRF header required
    r = c.post(f"/editions/{eid}/registration", json=body, headers=H)
    assert r.status_code == 201, r.text
    d = r.json(); token, v = d["token"], d["version"]
    codes = [i["code"] for i in d["items"]]
    assert sorted(codes) == ["COMP 110", "MATH 100"] and d["items"][0]["code"] == "COMP 110"       # COMP 210 needs COMP 110: it goes first
    assert not d["summary"]["done"]
    got = c.post(f"/registration/{token}/tap", json={"code": "comp 110", "action": "got_it", "version": v}, headers=H)
    assert got.status_code == 200 and got.json()["version"] == v + 1
    # a stale tab is told, with the latest state
    stale = c.post(f"/registration/{token}/tap", json={"code": "MATH 100", "action": "full", "version": v}, headers=H)
    assert stale.status_code == 409 and stale.json()["detail"]["session"]["version"] == v + 1
    full = c.post(f"/registration/{token}/tap", json={"code": "MATH 100", "action": "full", "version": v + 1}, headers=H).json()
    item = next(i for i in full["items"] if i["code"] == "MATH 100")
    assert item["status"] == "full" and isinstance(item["swaps"], list) and item["wait"]["to_term"] > 0
    # refresh: everything is still there
    again = c.get(f"/registration/{token}").json()
    assert again["version"] == v + 2 and [i["status"] for i in again["items"]].count("registered") == 1
    # a replacement that was not offered is refused
    assert c.post(f"/registration/{token}/swap", json={"code": "MATH 100", "to": "COMP 210", "version": v + 2}, headers=H).status_code == 422
    if item["swaps"]:
        pick = item["swaps"][0]["code"]
        sw = c.post(f"/registration/{token}/swap", json={"code": "MATH 100", "to": pick, "version": v + 2}, headers=H).json()
        assert next(i for i in sw["items"] if i["code"] == "MATH 100")["swapped_to"] == pick
        assert any(i["code"] == pick and i["status"] == "todo" for i in sw["items"])
    undo = c.post(f"/registration/{token}/tap", json={"code": "COMP 110", "action": "undo", "version": c.get(f"/registration/{token}").json()["version"]}, headers=H)
    assert undo.status_code == 200 and next(i for i in undo.json()["items"] if i["code"] == "COMP 110")["status"] == "todo"


def test_registration_needs_a_real_term_and_session(client_and_ids):
    c, eid = client_and_ids
    st = {"enrollments": [E("COMP 110", 0)], "profile": {"cohort": "2026-spring"}}
    assert c.post(f"/editions/{eid}/registration", json={"student": st, "programs": ["cs-major"], "term": 5}, headers=H).status_code == 422   # nothing planned there
    assert c.post(f"/editions/{eid}/registration", json={"student": st, "programs": ["nope"], "term": 0}, headers=H).status_code == 404
    assert c.get("/registration/not-a-real-token-value").status_code == 404
