"""Review dashboard: who gets in, what a verdict changes, and that school pages are shown without their scripts."""
import pytest
from degreebuddy.api import catalog_page
from degreebuddy.db.models import CatalogEdition, Course, Program, ReviewItem
from degreebuddy.ingest import publish, review, rules_stage
from degreebuddy.tests.test_accounts import H, client, env, sign_in  # noqa: F401  (env is a fixture)
from degreebuddy.tests.test_pipeline import static


@pytest.fixture()
def desk(env, monkeypatch):
    app, factory, mail = env
    monkeypatch.setenv("DEGREEBUDDY_ADMIN_EMAILS", "someone@demo.edu, Ann@demo.edu")
    with factory() as s:
        ed = s.query(CatalogEdition).one()
        rules_stage.parse_rules(s, ed, static())
        review.evaluate_review(s, ed)
        publish.publish_edition(s, ed.id)
        r = s.query(Program).filter_by(edition_id=ed.id, slug="cs-major").one().rule
        r.confidence, r.status = "low", "needs_review"
        s.commit()
        eid = ed.id
    c, _ = sign_in(app, mail)
    return app, factory, mail, c, eid


def verdict(c, eid, action, note="", key="cs-major", type="program", **kw):
    seen = kw.get("seen") or c.get(f"/admin/review/{eid}/item", params={"type": type, "key": key}).json()["seen"]
    return c.post(f"/admin/review/{eid}/verdict", json={"type": type, "key": key, "action": action, "note": note, "seen": seen}, headers=H)


def test_only_listed_accounts_get_in(desk, monkeypatch):
    app, _, mail, c, eid = desk
    paths = ["/admin/review/editions", f"/admin/review/{eid}/items", f"/admin/review/{eid}/item?type=program&key=cs-major", f"/admin/review/{eid}/source?type=program&key=cs-major"]
    other, _ = sign_in(app, mail, "bob@demo.edu")
    body = {"type": "program", "key": "cs-major", "action": "approve", "seen": "x"}
    for p in paths:
        assert client(app).get(p).status_code == 401 and other.get(p).status_code == 403
    assert client(app).post(f"/admin/review/{eid}/verdict", json=body, headers=H).status_code == 401
    assert other.post(f"/admin/review/{eid}/verdict", json=body, headers=H).status_code == 403
    assert c.post(f"/admin/review/{eid}/verdict", json=body).status_code == 403            # no CSRF header
    assert (c.get("/auth/session").json()["user"]["admin"], other.get("/auth/session").json()["user"]["admin"]) == (True, False)
    monkeypatch.setenv("DEGREEBUDDY_ADMIN_EMAILS", "")
    assert c.get(paths[0]).status_code == 403


def test_approving_lifts_the_warning_at_once_and_undo_restores_it(desk):
    _, factory, _, c, eid = desk
    trust = lambda: next(p["trust"] for p in c.get(f"/editions/{eid}/programs").json() if p["slug"] == "cs-major")
    audit = lambda: c.post(f"/editions/{eid}/audit", json={"student": {"profile": {"cohort": "2026-fall"}}, "programs": ["cs-major"]}).json()["audits"][0]
    before = c.get(f"/admin/review/{eid}/item?type=program&key=cs-major").json()
    assert trust() == "low" and audit()["percent"] is None
    done = verdict(c, eid, "approve").json()
    assert (done["state"], done["rule"]["reviewed_by"], done["reasons"]) == ("approved", "ann@demo.edu", [])
    assert trust() == "reviewed" and audit()["trust"] == "reviewed" and audit()["percent"] is not None
    back = verdict(c, eid, "undo").json()
    assert (back["state"], back["reasons"], back["rule"]["status"]) == ("open", before["reasons"], "needs_review")
    assert trust() == "low" and audit()["percent"] is None


def test_a_flag_needs_a_note_withdraws_approval_and_survives_reprocessing(desk):
    _, factory, _, c, eid = desk
    assert verdict(c, eid, "flag", " ").status_code == 422
    verdict(c, eid, "approve")
    assert verdict(c, eid, "flag", "Two electives, not one").json()["note"] == "Two electives, not one"
    with factory() as s:
        review.evaluate_review(s, s.get(CatalogEdition, eid))
        assert s.query(ReviewItem).filter_by(edition_id=eid, reason=review.FLAGGED, status="open").count() == 1
        assert s.query(Program).filter_by(edition_id=eid, slug="cs-major").one().rule.status == "needs_review"
    assert next(i for i in c.get(f"/admin/review/{eid}/items").json() if i["key"] == "cs-major")["state"] == "flagged"
    assert verdict(c, eid, "approve").json()["state"] == "approved"


def test_a_verdict_on_rules_that_changed_meanwhile_is_refused(desk):
    _, _, _, c, eid = desk
    assert verdict(c, eid, "approve", seen="stale").status_code == 409


def test_courses_can_be_approved(desk):
    _, factory, _, c, eid = desk
    row = next(i for i in c.get(f"/admin/review/{eid}/items?type=course").json() if i["has_rule"])
    got = verdict(c, eid, "approve", key=row["key"], type="course").json()
    assert got["state"] == "approved" and got["course"]["requisites_text"]
    with factory() as s:
        assert s.query(Course).filter_by(edition_id=eid, code=row["key"]).one().requisite_rule.reviewed_by == "ann@demo.edu"


PAGE = """<html><head><link rel="stylesheet" href="/css/a.css"></head><body onload="x()"><div id="content"><h1>CS</h1><script>bad()</script>
<ul id="tabs"><li><a href="#text">About</a></li><li><a href="#requirementstext">Requirements</a></li></ul>
<div id="textcontainer" class="tab_content">Hello</div><div id="requirementstextcontainer" class="tab_content">
<a href="javascript:bad()" onclick="bad()">Take COMP 110</a></div></div></body></html>"""
COURSES = '<div id="content"><div class="courseblock"><b>COMP 110H.</b> Honors</div><div class="courseblock"><b>COMP\xa0110.</b> Plain</div></div>'


def test_catalog_page_is_cleaned_and_requirements_come_first():
    out, _ = catalog_page.clean(PAGE, "https://catalog.demo.edu/cs/")
    assert "bad()" not in out and "<script" not in out and "https://catalog.demo.edu/css/a.css" in out
    assert out.index("Requirements</div>") < out.index("Take COMP 110") < out.index("About</div>") < out.index("Hello")


def test_course_page_is_cut_to_the_course():
    out, found = catalog_page.clean(COURSES, "https://catalog.demo.edu/", "COMP 110")
    assert found and "Plain" in out and "Honors" not in out
    out, found = catalog_page.clean(COURSES, "https://catalog.demo.edu/", "COMP 999")
    assert not found and "Honors" in out


def test_source_route_uses_the_stored_address(desk, monkeypatch):
    _, factory, _, c, eid = desk
    asked = []
    monkeypatch.setattr(catalog_page, "download", lambda u: asked.append(u) or PAGE)
    r = c.get(f"/admin/review/{eid}/source?type=program&key=cs-major").json()
    with factory() as s:
        assert asked == [s.query(Program).filter_by(edition_id=eid, slug="cs-major").one().url]
    assert "Take COMP 110" in r["html"]
    monkeypatch.setattr(catalog_page, "download", lambda u: (_ for _ in ()).throw(catalog_page.PageError("no answer")))
    assert c.get(f"/admin/review/{eid}/source?type=program&key=cs-major").status_code == 502


def test_a_dropped_connection_is_retried_once_and_pages_are_kept(monkeypatch):
    calls = []

    class Page:
        status_code, text, url = 200, "hello", "https://catalog.demo.edu/x"

    def get(url, **kw):
        calls.append(url)
        if len(calls) == 1 or url.endswith("/down"):
            raise catalog_page.requests.ConnectionError()
        return Page

    monkeypatch.setattr(catalog_page.requests, "get", get)
    monkeypatch.setattr(catalog_page.time, "sleep", lambda s: None)
    assert [catalog_page.download(Page.url) for _ in range(2)] == ["hello", "hello"] and len(calls) == 2
    with pytest.raises(catalog_page.PageError):
        catalog_page.download("https://catalog.demo.edu/down")
    with pytest.raises(catalog_page.PageError):
        catalog_page.download("http://catalog.demo.edu/plain")


def test_reviewer_sees_the_corrected_rules_that_students_get(desk, monkeypatch):
    from degreebuddy.api import admin_routes
    from degreebuddy.engine import EngineConfig
    _, factory, _, c, eid = desk
    before = c.get(f"/admin/review/{eid}/item?type=program&key=cs-major").json()
    assert before["rule"]["corrected"] is False
    with factory() as s:
        label = s.get(CatalogEdition, eid).label
    fixes = {label: {"amend": {"cs-major": [{"limit": {"kind": "other", "scope": "overall", "text": "Only one seminar.", "limits": []}}]}}}
    monkeypatch.setattr(admin_routes, "engine_config", lambda school: EngineConfig.from_dict({"rule_fixes": fixes}))
    after = c.get(f"/admin/review/{eid}/item?type=program&key=cs-major").json()
    assert after["rule"]["corrected"] and after["rule"]["rules"]["constraints"][-1]["text"] == "Only one seminar."
    assert verdict(c, eid, "approve", seen=before["seen"]).status_code == 409       # approved what they saw, or not at all
    assert verdict(c, eid, "approve").json()["state"] == "approved"
    with factory() as s:                                                            # the stored copy is left as it was
        assert s.query(Program).filter_by(edition_id=eid, slug="cs-major").one().rule.rules == before["rule"]["rules"]
