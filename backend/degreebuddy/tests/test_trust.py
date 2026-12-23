"""Unreviewed rules say so, low-confidence rules make no completion claim, and publishing one catalog year leaves the others up."""
import pytest
from fastapi.testclient import TestClient
from degreebuddy.advisor.context import PlanContext, PlanState
from degreebuddy.advisor.tools import ToolBox
from degreebuddy.api.app import create_app
from degreebuddy.db.models import CatalogEdition, Program
from degreebuddy.db.session import make_session_factory
from degreebuddy.engine import CatalogView
from degreebuddy.engine.catalog import trust_level
from degreebuddy.ingest import publish, review, rules_stage
from degreebuddy.tests.dbutil import test_engine as make_test_engine
from degreebuddy.tests.test_pipeline import ingest, static

DONE = {"enrollments": [{"code": c, "term": t, "status": "completed", "grade": "A"} for t, c in enumerate(("COMP 110", "COMP 210"))],
        "profile": {"cohort": "2026-fall", "programs": ["cs-major"]}}


@pytest.fixture()
def site(tmp_path):
    """(factory, edition id, set_rule(status, confidence) -> a fresh client)"""
    factory = make_session_factory(make_test_engine(f"{tmp_path}/t.db"))
    with factory() as s:
        _, ed, _ = ingest(s)
        rules_stage.parse_rules(s, ed, static())
        review.evaluate_review(s, ed)
        publish.publish_edition(s, ed.id)
        eid = ed.id

    def set_rule(status, confidence):
        with factory() as s:
            r = s.query(Program).filter_by(edition_id=eid, slug="cs-major").one().rule
            r.status, r.confidence = status, confidence
            s.commit()
        return TestClient(create_app(factory))
    return factory, eid, set_rule


def test_trust_level():
    cases = {("approved", "low"): "reviewed", ("needs_review", "low"): "low", ("auto", "low"): "low", ("needs_review", "medium"): "unreviewed", ("auto", "high"): "unreviewed"}
    assert {k: trust_level(*k) for k in cases} == cases


@pytest.mark.parametrize("status,confidence,trust", [("needs_review", "medium", "unreviewed"), ("needs_review", "low", "low"), ("approved", "low", "reviewed")])
def test_audit_and_program_lists_carry_trust(site, status, confidence, trust):
    _, eid, set_rule = site
    c = set_rule(status, confidence)
    a = c.post(f"/editions/{eid}/audit", json={"student": DONE, "programs": ["cs-major"]}).json()["audits"][0]
    assert a["trust"] == trust and a["sections"]
    assert (a["percent"], a["status"]) == ((None, "unknown") if trust == "low" else (100.0, "satisfied"))
    row = next(p for p in c.get(f"/editions/{eid}/programs").json() if p["slug"] == "cs-major")
    assert row["trust"] == trust and row["url"]
    assert c.get(f"/editions/{eid}/programs/cs-major").json()["rules"]["trust"] == trust


def test_auto_plan_refuses_low_confidence_rules(site):
    pytest.importorskip("ortools")
    _, eid, set_rule = site
    body = {"student": {"profile": {"cohort": "2026-fall"}}, "programs": ["cs-major"]}
    r = set_rule("needs_review", "low").post(f"/editions/{eid}/plan/generate", json=body)
    assert r.status_code == 422 and "not available" in r.json()["detail"]
    assert set_rule("approved", "low").post(f"/editions/{eid}/plan/generate", json=body).status_code == 200


def test_buddy_states_no_percentage_for_low_confidence_rules(site):
    factory, eid, set_rule = site
    set_rule("needs_review", "low")
    with factory() as s:
        cat = CatalogView.from_db(s, eid)
    ctx = PlanContext(cat, PlanState(edition_id=eid, student=DONE))
    tb = ToolBox.__new__(ToolBox)               # these tools use no toolbox state
    assert tb.t_show_progress(ctx).cards[0]["items"][0].get("percent") is None
    assert tb._progress(ctx, ctx.state) == []
    assert "cannot auto-plan" in str(tb.t_generate_plan(ctx).result)


def test_publishing_an_older_year_keeps_the_newest_available(site):
    factory, eid, set_rule = site
    with factory() as s:
        new = s.get(CatalogEdition, eid)
        old = CatalogEdition(school_id=new.school_id, label="2001-02", status="draft")
        s.add(old)
        s.commit()
        assert old.label < new.label
        publish.publish_edition(s, old.id)
        old_id = old.id
    c = set_rule("needs_review", "medium")
    assert [c.get(f"/editions/{i}/programs").status_code for i in (eid, old_id)] == [200, 200]
    sc = c.get("/schools").json()[0]
    assert sc["published_edition"]["id"] == eid and [e["id"] for e in sc["editions"]] == [old_id, eid]
