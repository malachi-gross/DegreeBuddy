import pytest
from fastapi.testclient import TestClient
from degreebuddy.engine import EngineConfig
from degreebuddy.tests.test_api import client_and_ids, test_unpublished_editions_are_not_served  # noqa: F401  (reuse fixture)


def E(code, term, status="planned", **kw):
    return {"code": code, "term": term, "status": status, **kw}


def test_requisite_check_endpoint(client_and_ids):
    c, eid = client_and_ids
    url = f"/editions/{eid}/requisites/check"
    bad = c.post(url, json={"student": {"enrollments": []}, "code": "comp 210", "term": 1}).json()
    assert bad["status"] == "unsatisfied"
    ok = c.post(url, json={"student": {"enrollments": [E("COMP 110", 0, "completed", grade="B")]}, "code": "COMP 210", "term": 1}).json()
    assert ok["status"] == "satisfied"
    low = c.post(url, json={"student": {"enrollments": [E("COMP 110", 0, "completed", grade="D")]}, "code": "COMP 210", "term": 1}).json()
    assert low["status"] == "unsatisfied"                      # demo rule needs C or better
    assert c.post(url, json={"student": {}, "code": "NOPE 1", "term": 1}).status_code == 404


def test_plan_validate_endpoint(client_and_ids):
    c, eid = client_and_ids
    r = c.post(f"/editions/{eid}/plan/validate", json={"student": {"enrollments": [E("COMP 210", 0), E("COMP 110", 1)]}}).json()
    assert r["ok"] is False and r["issues"][0]["kind"] == "requisite" and r["issues"][0]["code"] == "COMP 210"
    r = c.post(f"/editions/{eid}/plan/validate", json={"student": {"enrollments": [E("COMP 110", 0), E("COMP 210", 1)]}}).json()
    assert r["ok"] is True


def test_plan_links_endpoint(client_and_ids):
    c, eid = client_and_ids
    url = f"/editions/{eid}/plan/links"
    assert c.post(url, json={"codes": ["comp 110", "COMP 210", "COMP 210"]}).json() == {"needs": {"COMP 210": ["COMP 110"]}}
    assert c.post(url, json={"codes": ["COMP 210"]}).json() == {"needs": {}}                    # only courses that are in the plan
    assert c.post(url, json={"codes": ["COMP 210", "GONE 999"]}).json() == {"needs": {}}        # a course the catalog no longer has
    assert c.post(url, json={"codes": ["not a code"]}).status_code == 422 and c.post(url, json={"codes": ["COMP 110"] * 401}).status_code == 422
    assert c.post("/editions/99999/plan/links", json={"codes": []}).status_code == 404


def test_audit_endpoint(client_and_ids):
    c, eid = client_and_ids
    url = f"/editions/{eid}/audit"
    r = c.post(url, json={"student": {"enrollments": [E("COMP 110", 0, "completed", grade="A")]}, "programs": ["cs-major"]}).json()
    a = r["audits"][0]
    assert a["slug"] == "cs-major" and a["status"] in ("partial", "unknown") and 0 < a["percent"] < 100
    # planned courses count only when asked
    only_done = c.post(url, json={"student": {"enrollments": [E("COMP 110", 0, "planned")]}, "programs": ["cs-major"], "assume_planned": False}).json()["audits"][0]
    assert only_done["percent"] == 0
    assert c.post(url, json={"student": {}, "programs": ["nope"]}).status_code == 404


def test_input_validation_and_limits(client_and_ids):
    c, eid = client_and_ids
    url = f"/editions/{eid}/plan/validate"
    assert c.post(url, json={"student": {"enrollments": [E("not a code", 0)]}}).status_code == 422
    assert c.post(url, json={"student": {"enrollments": [E("COMP 110", 99)]}}).status_code == 422
    assert c.post(url, json={"student": {"enrollments": [E("COMP 110", 0)] * 401}}).status_code == 422
    assert c.post(url, json={"student": {"surprise": 1}}).status_code == 422
    assert c.post(f"/editions/99999/plan/validate", json={"student": {}}).status_code == 404


def test_engine_config_from_school_snapshot():
    cfg = EngineConfig.from_dict({"honors_suffix": "H", "term_credit_limits": [10, 20], "bogus": 1})
    assert cfg.honors_suffix == "H" and cfg.term_credit_limits == (10.0, 20.0)
    assert EngineConfig.from_dict(None).honors_suffix is None


def test_pool_courses_endpoint(client_and_ids):
    c, eid = client_and_ids
    url = f"/editions/{eid}/pool/courses"
    r = c.post(url, json={"include": [{"subjects": ["COMP"]}]}).json()
    assert [x["code"] for x in r["items"]] == ["COMP 110", "COMP 210"]
    r = c.post(url, json={"include": [{"subjects": ["COMP"]}], "exclude": [{"codes": ["COMP 110"]}]}).json()
    assert [x["code"] for x in r["items"]] == ["COMP 210"]
    r = c.post(url, json={"include": [{"subjects": ["COMP"]}], "hide_codes": ["COMP 110"], "q": "struct"}).json()
    assert [x["code"] for x in r["items"]] == ["COMP 210"]
    r = c.post(url, json={"include": [{"by_approval": True, "description": "approved electives"}]}).json()
    assert r["items"] == [] and r["unmatchable"] == ["approved electives"]
    r = c.post(url, json={"include": [{"bundles": [["COMP 110", "COMP 210"]]}]}).json()          # courses that count only together say so, and nothing else matches
    assert [(x["code"], x["take_with"]) for x in r["items"]] == [("COMP 110", ["COMP 210"]), ("COMP 210", ["COMP 110"])]
    assert c.post(url, json={"include": []}).status_code == 422
    assert c.post(url, json={"include": [{"subjects": ["COMP"]}], "limit": 1}).json()["truncated"] is True


def test_calendar_endpoint_and_spring_start_limits(client_and_ids):
    c, eid = client_and_ids
    r = c.get(f"/editions/{eid}/calendar", params={"cohort": "2027-spring", "count": 4}).json()
    assert [s["key"] for s in r["slots"]] == ["2027-spring", "2027-summer", "2027-fall", "2028-spring"]
    assert r["slots"][1]["optional"] is True and r["terms"][0]["name"] == "fall"
    assert c.get(f"/editions/{eid}/calendar", params={"cohort": "2027-winter"}).status_code == 422
    # a heavy summer is judged against the summer limit (9), not the regular one (18)
    en = [E("COMP 110", 1), E("COMP 210", 1), E("MATH 100", 1), {"code": "COMP 110H", "term": 1, "status": "planned"}]
    r = c.post(f"/editions/{eid}/plan/validate", json={"student": {"enrollments": en, "profile": {"cohort": "2027-spring"}}}).json()
    assert any(i["kind"] == "credit_load" and i["term"] == 1 for i in r["issues"])


def test_generate_endpoint(client_and_ids):
    pytest.importorskip("ortools")
    c, eid = client_and_ids
    url = f"/editions/{eid}/plan/generate"
    body = {"student": {"enrollments": [], "profile": {"cohort": "2026-spring"}}, "programs": ["cs-major"], "options": {"summers": "use", "regular_terms": 6}}
    r = c.post(url, json=body)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["status"] in ("ok", "verified_with_gaps") and {i["code"] for i in d["items"] if i["code"]} >= {"COMP 110", "COMP 210"}
    t = {i["code"]: i["term"] for i in d["items"] if i["code"]}
    assert t["COMP 110"] < t["COMP 210"]                      # the demo prerequisite is respected
    assert c.post(url, json={**body, "programs": ["nope"]}).status_code == 404
    assert c.post(url, json={"student": {}, "programs": ["cs-major"]}).status_code == 422          # no entry term
    assert c.post(url, json={**body, "options": {"summers": "sometimes"}}).status_code == 422


def test_unassigned_credits_count_toward_total_credit_rules():
    from degreebuddy.engine import StudentRecord, StudentProfile
    from degreebuddy.tests.test_engine import cat_with, S as S_, audit_program, Status
    p = {"sections": [{"name": "R", "root": {"type": "course", "code": "AAA 100"}}], "constraints": [{"kind": "min_total_credits", "value": 6, "scope": "overall", "text": "6 credits"}]}
    cat = cat_with(programs={"p": p})
    st = S_(("AAA 100", 0, "completed", "A"))
    assert audit_program(cat, st, "p").status == Status.PARTIAL
    st.unassigned_credits = 3
    assert audit_program(cat, st, "p").status == Status.SATISFIED


def test_swap_and_flexibility_endpoints(client_and_ids):
    pytest.importorskip("ortools")
    c, eid = client_and_ids
    st = {"enrollments": [E("COMP 110", 0), E("COMP 210", 1)], "profile": {"cohort": "2026-spring"}}
    url = f"/editions/{eid}/plan/swaps"
    r = c.post(url, json={"student": st, "programs": ["cs-major"], "code": "comp 210"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["dropped"] == "COMP 210" and d["term"] == 1 and {"swaps", "blocked", "needed", "message"} <= d.keys()
    assert d["wait"]["code"] == "COMP 210" and d["wait"]["to_term"] > 1 and d["wait"]["label"] in ("flexible", "watch", "critical")
    assert c.post(url, json={"student": st, "programs": ["cs-major"], "code": "MATH 100"}).status_code == 404     # not in the plan
    assert c.post(url, json={"student": st, "programs": ["nope"], "code": "COMP 210"}).status_code == 404
    f = c.post(f"/editions/{eid}/plan/flexibility", json={"student": st, "programs": ["cs-major"], "term": 1})
    assert f.status_code == 200, f.text
    rows = f.json()["courses"]
    assert [x["code"] for x in rows] == ["COMP 210"] and rows[0]["label"] in ("flexible", "watch", "critical")
    assert c.post(f"/editions/{eid}/plan/flexibility", json={"student": st, "programs": ["cs-major"], "term": 99}).status_code == 422
