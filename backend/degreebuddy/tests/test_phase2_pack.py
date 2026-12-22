"""Phase 2: a school is a pack. Everything the product shows about a school comes from SchoolConfig, copied to the database."""
import dataclasses
import pytest
from fastapi.testclient import TestClient
from degreebuddy.api.app import create_app
from degreebuddy.api.plan_data import CURRENT_VERSION, migrate_plan_data
from degreebuddy.db.models import School
from degreebuddy.db.session import make_session_factory
from degreebuddy.ingest import crawl, publish, review, rules_stage, parse, load
from degreebuddy.schools import all_schools
from degreebuddy.schools.base import Equivalent
from degreebuddy.tests.dbutil import test_engine
from degreebuddy.tests.demo_school import DEMO, FakeFetcher
from degreebuddy.tests.test_pipeline import static
from degreebuddy.tools import sync_schools

PACK = dataclasses.replace(
    DEMO,
    theme={"accent": "#0a7", "short_name": "Demo", "monogram": "D"},
    portal={"portal": "DemoNet", "cart": "Basket"},
    registration={"windows": [{"term": "fall-2027", "opens": "2027-04-04", "note": "by class year"}]},
    supports={"offering_history": False, "audit_import": True},
    equivalents=(Equivalent(external="AP Calculus AB 4", code="MATH 100", certainty="likely", source_url="https://cat.demo.edu/ap"),),
    sample_plan=((("COMP 110", "Intro Programming", 0), ("MATH 100", "Pre-Calculus", 1)), (("COMP 210", "Data Structures", 0),)),
    engine={"degree_credits": 90, "unit_label": "points", "default_course_credits": 2},
)


def build(tmp_path, cfg=PACK):
    engine = test_engine(f"{tmp_path}/p2.db")
    factory = make_session_factory(engine)
    with factory() as s:
        run = crawl.crawl(s, cfg, FakeFetcher())
        parsed = parse.parse_run(s, cfg, run.id)
        ed, _ = load.load_edition(s, cfg, parsed, run.id)
        rules_stage.parse_rules(s, ed, static())
        review.evaluate_review(s, ed)
        publish.publish_edition(s, ed.id)
    return factory


def test_a_school_with_only_a_pack_reaches_the_api(tmp_path):
    """Exit test: nothing school-specific lives outside the pack (the fictional school has no frontend or API code of its own)."""
    c = TestClient(create_app(build(tmp_path)))
    school = next(x for x in c.get("/schools").json() if x["slug"] == "demo")
    assert school["portal"] == {"portal": "DemoNet", "cart": "Basket"}
    assert school["supports"] == {"offering_history": False, "audit_import": True}
    assert school["registration"]["windows"][0]["opens"] == "2027-04-04"
    assert school["sample_plan"][0][0] == ["COMP 110", "Intro Programming", 0]
    cal = school["calendar"]
    assert (cal["degree_credits"], cal["unit_label"], cal["default_course_credits"]) == (90, "points", 2)


def test_snapshot_carries_every_pack_field_as_plain_data():
    snap = PACK.snapshot()
    import json
    json.dumps(snap)                                       # must be storable as JSON
    assert snap["equivalents"] == [{"external": "AP Calculus AB 4", "code": "MATH 100", "certainty": "likely", "source_url": "https://cat.demo.edu/ap", "note": ""}]
    for key in ("portal", "registration", "supports", "sharing_rules", "sample_plan"):
        assert key in snap


def test_real_schools_have_sample_plans_and_portal_names():
    for cfg in all_schools():
        assert len(cfg.sample_plan) == 8 and all(len(t) >= 3 for t in cfg.sample_plan), cfg.slug
        assert cfg.portal.get("portal"), cfg.slug
        assert {k for _c, _t, k in (c for t in cfg.sample_plan for c in t)} <= {0, 1, 2, 3}


def test_sync_updates_the_stored_pack_and_only_what_changed(tmp_path, monkeypatch):
    factory = build(tmp_path)
    monkeypatch.setattr(sync_schools, "all_schools", lambda: [PACK])
    with factory() as s:
        assert sync_schools.sync(s) == {}                  # the crawl just wrote it: nothing to do
        newer = dataclasses.replace(PACK, theme={**PACK.theme, "accent": "#123456"}, portal={"portal": "DemoNet 2"})
        monkeypatch.setattr(sync_schools, "all_schools", lambda: [newer])
        assert sync_schools.sync(s, dry_run=True) == {"demo": ["portal", "theme"]}
        assert s.query(School).one().config["theme"]["accent"] == "#0a7"          # dry run wrote nothing
        assert sync_schools.sync(s) == {"demo": ["portal", "theme"]}
        assert s.query(School).one().config["theme"]["accent"] == "#123456"
        assert sync_schools.sync(s) == {}


def test_sync_ignores_schools_that_have_not_been_crawled(tmp_path, monkeypatch):
    factory = build(tmp_path)
    ghost = dataclasses.replace(PACK, slug="ghost", name="Ghost U")
    monkeypatch.setattr(sync_schools, "all_schools", lambda: [ghost])
    with factory() as s:
        assert sync_schools.sync(s) == {}
        assert s.query(School).filter_by(slug="ghost").count() == 0


def test_old_plans_are_upgraded_not_discarded():
    old = {"entry": {"year": 2026, "season": "fall"}, "courses": [{"code": "COMP 110", "title": "x", "credits": 3, "term": 0, "status": "planned", "source": "resident"}]}
    new = migrate_plan_data(old)
    assert new["v"] == CURRENT_VERSION and new["programs"] == [] and new["showSummers"] is False
    assert new["courses"] == old["courses"] and "v" not in old               # input untouched
    assert migrate_plan_data(new) == new                                      # idempotent
    future = {"v": CURRENT_VERSION + 1, "weird": True}
    assert migrate_plan_data(future) == future                                # newer than we know: shown as is, not mangled
    assert migrate_plan_data(None) is None


def test_saved_plan_with_no_version_is_served_upgraded(env):
    from degreebuddy.db.models import Plan
    from degreebuddy.tests.test_accounts import H, PLAN, sign_in
    app, factory, mail = env
    c, _ = sign_in(app, mail)
    pid = c.post("/plans", json={"name": "A", "data": PLAN}, headers=H).json()["id"]
    with factory() as s:                                    # simulate a plan written before versions existed
        p = s.get(Plan, pid); p.data = {"entry": {"year": 2026, "season": "fall"}, "courses": []}; s.commit()
    got = c.get(f"/plans/{pid}").json()
    assert got["data"]["v"] == CURRENT_VERSION and got["data"]["programs"] == [] and got["data"]["showSummers"] is False
    new = c.post("/plans", json={"name": "B", "data": PLAN}, headers=H).json()
    assert new["data"]["v"] == CURRENT_VERSION                 # new plans are stamped


from degreebuddy.tests.test_accounts import env      # noqa: E402,F401  (the fixture)
