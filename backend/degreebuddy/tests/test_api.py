import pytest
from fastapi.testclient import TestClient
from degreebuddy.api.app import create_app
from degreebuddy.db.session import make_session_factory
from degreebuddy.tests.dbutil import test_engine
from degreebuddy.ingest import publish, review, rules_stage
from degreebuddy.tests.demo_school import REQ_210_V1, PROG_RULE
from degreebuddy.tests.test_pipeline import ingest, static


@pytest.fixture()
def client_and_ids(tmp_path):
    engine = test_engine(f"{tmp_path}/api.db")
    factory = make_session_factory(engine)
    with factory() as s:
        _, ed, _ = ingest(s)
        rules_stage.parse_rules(s, ed, static())
        review.evaluate_review(s, ed)
        publish.publish_edition(s, ed.id)
        eid = ed.id
    return TestClient(create_app(factory)), eid


def test_public_catalog_endpoints(client_and_ids):
    c, eid = client_and_ids
    assert c.get("/health").json() == {"ok": True}
    assert c.get("/schools").json()[0]["published_edition"]["id"] == eid
    r = c.get(f"/editions/{eid}/courses", params={"q": "structures"}).json()
    assert r["total"] == 1 and r["items"][0]["code"] == "COMP 210"
    for q in ("comp210", "COMP-210", "comp 210", "Comp210"):               # spaces, hyphens and case do not matter in a course code
        assert [x["code"] for x in c.get(f"/editions/{eid}/courses", params={"q": q}).json()["items"]] == ["COMP 210"], q
    subs = c.get(f"/editions/{eid}/subjects").json()
    assert any(x["subject"] == "COMP" and x["count"] >= 1 for x in subs)
    assert c.get(f"/editions/{eid}/courses", params={"subject": "comp"}).json()["total"] >= 1
    one = c.get(f"/editions/{eid}/courses", params={"subject": "comp"}).json()["total"]
    both = c.get(f"/editions/{eid}/courses", params={"subject": ["comp", "NOPE"]}).json()["total"]
    assert both == one                                                        # several departments: any of them, an unknown one adds nothing
    assert c.get(f"/editions/{eid}/courses", params={"subject": ["comp", "math"]}).json()["total"] >= one
    d = c.get(f"/editions/{eid}/courses/comp 210").json()
    assert d["requisites"]["rules"]["root"]["code"] == "COMP 110" and d["requisites"]["status"] == "auto"
    assert c.get(f"/editions/{eid}/courses/NOPE 1").status_code == 404
    p = c.get(f"/editions/{eid}/programs/cs-major").json()
    assert p["rules"]["rules"]["sections"][0]["name"] == "Core"


def test_catalog_level_and_attribute_filters(client_and_ids):
    c, eid = client_and_ids
    base = c.get(f"/editions/{eid}/courses", params={"limit": 100}).json()
    lv = lambda n: c.get(f"/editions/{eid}/courses", params={"level": n, "limit": 100}).json()
    assert {x["code"].split()[1][0] for x in lv(2)["items"]} <= {"2"}
    assert lv(1)["total"] + lv(2)["total"] + lv(3)["total"] + lv(4)["total"] + lv(5)["total"] <= base["total"]
    assert all(x["code"].split()[1][0] == "5" for x in lv(5)["items"])        # one hundreds digit, not "500 and above"
    up = lambda n: c.get(f"/editions/{eid}/courses", params={"level_min": n, "limit": 100}).json()
    assert up(1)["total"] == base["total"] and up(3)["total"] == lv(3)["total"] + lv(4)["total"] + up(5)["total"]   # level_min: that hundred and everything above
    assert all(x["code"].split()[1][0] >= "3" for x in up(3)["items"])
    assert c.get(f"/editions/{eid}/courses", params={"attr": "NO-SUCH-TAG"}).json()["total"] == 0
    assert isinstance(c.get(f"/editions/{eid}/attributes").json(), list)


def test_unpublished_editions_are_not_served(tmp_path):
    engine = test_engine(f"{tmp_path}/d.db")
    factory = make_session_factory(engine)
    with factory() as s:
        _, ed, _ = ingest(s); eid = ed.id           # draft only
    assert TestClient(create_app(factory)).get(f"/editions/{eid}/courses").status_code == 404


def test_admin_routes_locked_by_default_and_with_wrong_token(client_and_ids, monkeypatch):
    c, eid = client_and_ids
    monkeypatch.delenv("DEGREEBUDDY_ADMIN_TOKEN", raising=False)
    assert c.get(f"/admin/editions/{eid}/review", headers={"X-Admin-Token": "anything"}).status_code == 403
    monkeypatch.setenv("DEGREEBUDDY_ADMIN_TOKEN", "s3cret")
    assert c.get(f"/admin/editions/{eid}/review").status_code == 403
    assert c.get(f"/admin/editions/{eid}/review", headers={"X-Admin-Token": "wrong"}).status_code == 403
    assert c.get(f"/admin/editions/{eid}/review", headers={"X-Admin-Token": "s3cret"}).status_code == 200


def test_draft_switch_is_off_by_default_and_works_when_set(tmp_path, monkeypatch):
    engine = test_engine(f"{tmp_path}/dev.db")
    factory = make_session_factory(engine)
    with factory() as s:
        _, ed, _ = ingest(s); eid = ed.id
    c = TestClient(create_app(factory))
    monkeypatch.delenv("DEGREEBUDDY_ALLOW_DRAFT", raising=False)
    assert c.get(f"/editions/{eid}/courses").status_code == 404
    assert c.post(f"/editions/{eid}/plan/validate", json={"student": {}}).status_code == 404
    assert c.get("/schools").json()[0]["published_edition"] is None
    monkeypatch.setenv("DEGREEBUDDY_ALLOW_DRAFT", "1")
    assert c.get(f"/editions/{eid}/courses").status_code == 200
    assert c.post(f"/editions/{eid}/plan/validate", json={"student": {}}).status_code == 200
    assert c.get("/schools").json()[0]["published_edition"]["status"] == "draft"


def test_startup_cache_warming_never_stops_the_api(client_and_ids, monkeypatch):
    """DEGREEBUDDY_WARM_CACHE=1 builds the newest catalogs in a background thread at startup; the API answers meanwhile and afterwards."""
    monkeypatch.setenv("DEGREEBUDDY_WARM_CACHE", "1")
    c, eid = client_and_ids
    with c:                                           # entering the client runs the startup hook
        assert c.get("/health").json() == {"ok": True}
        assert c.get(f"/editions/{eid}/programs").json()[0]["slug"]
