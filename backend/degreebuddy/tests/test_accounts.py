from datetime import timedelta
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func
from degreebuddy.api.app import create_app
from degreebuddy.auth.mailer import MemoryMailer
from degreebuddy.auth import service
from degreebuddy.db.models import AuthSession, LoginToken, Plan, PlanVersion, School, User
from degreebuddy.db.session import make_session_factory
from degreebuddy.tests.dbutil import test_engine
from degreebuddy.tests.test_pipeline import ingest

H = {"X-DegreeBuddy-CSRF": "1"}
PLAN = {"entry": {"year": 2026, "season": "fall"}, "programs": ["cs-major"], "showSummers": False,
        "courses": [{"code": "COMP 110", "title": "Intro", "credits": 3, "term": 0, "status": "planned", "source": "resident"}]}


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("DEGREEBUDDY_COOKIE_SECURE", "0")
    monkeypatch.delenv("DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL", raising=False)
    factory = make_session_factory(test_engine(f"{tmp_path}/acct.db"))
    with factory() as s:
        ingest(s)
        sc = s.query(School).first()
        sc.config = {**sc.config, "email_domains": ["demo.edu"]}
        s.commit()
    mail = MemoryMailer()
    app = create_app(factory, mailer=mail)
    return app, factory, mail


def client(app): return TestClient(app, base_url="http://localhost")


def sign_in(app, mail, email="ann@demo.edu"):
    c = client(app)
    assert c.post("/auth/request-link", json={"email": email}, headers=H).status_code == 202
    token = mail.sent[-1][1].split("token=")[1]
    r = c.post("/auth/verify", json={"token": token}, headers=H)
    assert r.status_code == 200, r.text
    return c, token


def test_link_flow_cookie_and_hashed_tokens(env):
    app, factory, mail = env
    c, token = sign_in(app, mail)
    assert c.get("/me").json()["email"] == "ann@demo.edu"
    set_cookie = client(app).post("/auth/request-link", json={"email": "bob@demo.edu"}, headers=H)
    assert set_cookie.status_code == 202
    with factory() as s:
        assert s.query(LoginToken).filter_by(token_hash=token).count() == 0         # only a hash is stored, never the token
        assert s.query(LoginToken).filter_by(token_hash=service.h(token)).count() == 1
        raw = [r.token_hash for r in s.query(AuthSession)]
        assert all(len(x) == 64 for x in raw)


def test_cookie_flags_and_secure_by_default(env, monkeypatch):
    app, factory, mail = env
    c = client(app)
    c.post("/auth/request-link", json={"email": "ann@demo.edu"}, headers=H)
    tok = mail.sent[-1][1].split("token=")[1]
    monkeypatch.delenv("DEGREEBUDDY_COOKIE_SECURE")                               # production default
    r = c.post("/auth/verify", json={"token": tok}, headers=H)
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "secure" in cookie


def test_link_is_single_use_and_expires(env):
    app, factory, mail = env
    c, token = sign_in(app, mail)
    assert client(app).post("/auth/verify", json={"token": token}, headers=H).status_code == 400      # already used
    client(app).post("/auth/request-link", json={"email": "ann@demo.edu"}, headers=H)
    t2 = mail.sent[-1][1].split("token=")[1]
    with factory() as s:
        row = s.query(LoginToken).filter_by(token_hash=service.h(t2)).one()
        row.expires_at = service.now() - timedelta(minutes=1); s.commit()
    assert client(app).post("/auth/verify", json={"token": t2}, headers=H).status_code == 400
    assert client(app).post("/auth/verify", json={"token": "x" * 40}, headers=H).status_code == 400


def test_email_domain_rules(env):
    app, factory, mail = env
    c = client(app)
    post = lambda e: c.post("/auth/request-link", json={"email": e}, headers=H).status_code
    assert post("a@demo.edu") == 202 and post("a@mail.demo.edu") == 202 and post("A@DEMO.EDU ") == 202
    assert post("a@gmail.com") == 422 and post("a@evildemo.edu") == 422 and post("a@demo.edu.evil.com") == 422 and post("nonsense") == 422
    n = len(mail.sent)
    assert n == 3                                                          # nothing was sent for the rejected ones


def test_dev_override_is_off_by_default_and_works_when_set(env, monkeypatch):
    app, factory, mail = env
    assert client(app).post("/auth/request-link", json={"email": "a@gmail.com"}, headers=H).status_code == 422
    monkeypatch.setenv("DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL", "1")
    assert client(app).post("/auth/request-link", json={"email": "a@gmail.com"}, headers=H).status_code == 202


def test_rate_limit_per_email(env):
    app, factory, mail = env
    c = client(app)
    codes = [c.post("/auth/request-link", json={"email": "ann@demo.edu"}, headers=H).status_code for _ in range(6)]
    assert codes == [202] * 5 + [429]


def test_csrf_header_required_for_state_changes(env):
    app, factory, mail = env
    c, _ = sign_in(app, mail)
    assert c.post("/plans", json={"name": "x", "data": PLAN}).status_code == 403
    assert c.post("/plans", json={"name": "x", "data": PLAN}, headers=H).status_code == 201
    assert c.post("/auth/logout").status_code == 403
    assert c.get("/plans").status_code == 200                              # reads need no header


def test_unauthenticated_is_rejected(env):
    app, factory, mail = env
    c = client(app)
    assert c.get("/me").status_code == 401 and c.get("/plans").status_code == 401
    assert c.post("/plans", json={"name": "x", "data": PLAN}, headers=H).status_code == 401
    c.cookies.set("pf_session", "forged")
    assert c.get("/me").status_code == 401
    # the quiet probe the frontend uses: always 200, user is null unless the session is real
    assert c.get("/auth/session").json() == {"user": None}
    good, _ = sign_in(app, mail)
    assert good.get("/auth/session").json()["user"]["email"] == "ann@demo.edu"


def test_plan_crud_versions_and_conflict(env):
    app, factory, mail = env
    c, _ = sign_in(app, mail)
    p = c.post("/plans", json={"name": "Plan A", "data": PLAN}, headers=H).json()
    assert p["version"] == 1 and len(p["id"]) == 32
    more = {**PLAN, "courses": PLAN["courses"] + [{"code": "COMP 210", "title": "DS", "credits": 3, "term": 1, "status": "planned", "source": "resident"}]}
    u = c.put(f"/plans/{p['id']}", json={"base_version": 1, "data": more}, headers=H).json()
    assert u["version"] == 2 and len(u["data"]["courses"]) == 2
    stale = c.put(f"/plans/{p['id']}", json={"base_version": 1, "name": "late"}, headers=H)
    assert stale.status_code == 409 and stale.json()["detail"]["current_version"] == 2
    assert c.put(f"/plans/{p['id']}", json={"base_version": 2, "name": "Renamed"}, headers=H).json()["version"] == 3
    vs = c.get(f"/plans/{p['id']}/versions").json()
    assert [v["version"] for v in vs] == [2, 1] and vs[1]["courses"] == 1
    back = c.post(f"/plans/{p['id']}/restore", json={"base_version": 3, "version": 1}, headers=H).json()
    assert back["version"] == 4 and len(back["data"]["courses"]) == 1 and back["name"] == "Plan A"
    assert [x["name"] for x in c.get("/plans").json()] == ["Plan A"]
    assert c.delete(f"/plans/{p['id']}", headers=H).status_code == 200 and c.get("/plans").json() == []


def test_history_is_pruned_and_plan_count_capped(env):
    app, factory, mail = env
    c, _ = sign_in(app, mail)
    p = c.post("/plans", json={"name": "P", "data": PLAN}, headers=H).json()
    for v in range(1, 26):
        c.put(f"/plans/{p['id']}", json={"base_version": v, "name": f"n{v}"}, headers=H)
    assert len(c.get(f"/plans/{p['id']}/versions").json()) == 20
    for i in range(19):
        assert c.post("/plans", json={"name": f"q{i}", "data": PLAN}, headers=H).status_code == 201
    assert c.post("/plans", json={"name": "one too many", "data": PLAN}, headers=H).status_code == 409


def test_users_cannot_see_or_touch_each_others_plans(env):
    app, factory, mail = env
    a, _ = sign_in(app, mail, "ann@demo.edu")
    b, _ = sign_in(app, mail, "bob@demo.edu")
    pid = a.post("/plans", json={"name": "private", "data": PLAN}, headers=H).json()["id"]
    assert b.get("/plans").json() == []
    assert b.get(f"/plans/{pid}").status_code == 404
    assert b.put(f"/plans/{pid}", json={"base_version": 1, "name": "hax"}, headers=H).status_code == 404
    assert b.delete(f"/plans/{pid}", headers=H).status_code == 404
    assert b.get(f"/plans/{pid}/versions").status_code == 404
    assert b.post(f"/plans/{pid}/restore", json={"base_version": 1, "version": 1}, headers=H).status_code == 404
    assert b.get("/plans/does-not-exist").status_code == 404                # same answer as someone else's plan
    assert a.get(f"/plans/{pid}").json()["name"] == "private"


def test_plan_payload_is_validated(env):
    app, factory, mail = env
    c, _ = sign_in(app, mail)
    bad_code = {**PLAN, "courses": [{**PLAN["courses"][0], "code": "<script>"}]}
    assert c.post("/plans", json={"name": "x", "data": bad_code}, headers=H).status_code == 422
    assert c.post("/plans", json={"name": "x", "data": {**PLAN, "evil": 1}}, headers=H).status_code == 422
    assert c.post("/plans", json={"name": "x", "data": {**PLAN, "courses": PLAN["courses"] * 401}}, headers=H).status_code == 422
    assert c.post("/plans", json={"name": "", "data": PLAN}, headers=H).status_code == 422
    assert c.post("/plans", json={"name": "x", "data": PLAN, "edition_id": 99999}, headers=H).status_code == 404


def test_logout_logout_all_and_delete_account(env):
    app, factory, mail = env
    c1, _ = sign_in(app, mail)
    c2, _ = sign_in(app, mail)                                              # second device
    c1.post("/plans", json={"name": "keep?", "data": PLAN}, headers=H)
    c1.post("/auth/logout", headers=H)
    assert c1.get("/me").status_code == 401 and c2.get("/me").status_code == 200     # only that session ended
    c2.post("/auth/logout-all", headers=H)
    assert c2.get("/me").status_code == 401
    c3, _ = sign_in(app, mail)
    assert c3.get("/plans").json()[0]["name"] == "keep?"
    assert c3.delete("/me", headers=H).status_code == 200
    with factory() as s:
        assert s.query(func.count(User.id)).scalar() == 0
        assert s.query(func.count(Plan.id)).scalar() == 0 and s.query(func.count(PlanVersion.id)).scalar() == 0
        assert s.query(func.count(AuthSession.id)).scalar() == 0 and s.query(func.count(LoginToken.id)).scalar() == 0
    assert c3.get("/me").status_code == 401


def test_cors_allows_only_the_app_origin_with_credentials(env):
    app, factory, mail = env
    c = client(app)
    ok = c.options("/plans", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "x-degreebuddy-csrf,content-type"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000" and ok.headers.get("access-control-allow-credentials") == "true"
    bad = c.options("/plans", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "x-degreebuddy-csrf"})
    assert "access-control-allow-origin" not in bad.headers


def test_share_link_is_read_only_revocable_and_private(env):
    app, factory, mail = env
    c, _ = sign_in(app, mail)
    p = c.post("/plans", json={"name": "Plan A", "data": PLAN}, headers=H).json()
    assert c.post("/shares", json={"plan_id": p["id"]}).status_code == 403                    # CSRF header required
    sh = c.post("/shares", json={"plan_id": p["id"]}, headers=H)
    assert sh.status_code == 201
    token, sid = sh.json()["token"], sh.json()["id"]
    anon = client(app)
    got = anon.get(f"/shared/{token}")
    assert got.status_code == 200 and got.headers["cache-control"] == "no-store"
    body = got.json()
    assert body["name"] == "Plan A" and body["data"]["programs"] == ["cs-major"] and "ann@demo.edu" not in got.text
    with factory() as s:
        from degreebuddy.db.models import SharedPlan
        row = s.query(SharedPlan).one()
        assert token not in row.token_hash and row.token_hash == service.h(token)           # only the hash is stored
    # a snapshot: later edits do not leak into the link
    c.put(f"/plans/{p['id']}", json={"base_version": 1, "name": "Renamed"}, headers=H)
    assert anon.get(f"/shared/{token}").json()["name"] == "Plan A"
    # others can neither share nor revoke this user's things
    other, _ = sign_in(app, mail, "bob@demo.edu")
    assert other.post("/shares", json={"plan_id": p["id"]}, headers=H).status_code == 404
    assert other.delete(f"/shares/{sid}", headers=H).status_code == 404
    assert other.get("/shares").json() == []
    assert anon.get("/shares").status_code == 401 and anon.post("/shares", json={"plan_id": p["id"]}, headers=H).status_code == 401
    # unknown / malformed tokens look the same as revoked ones
    assert anon.get("/shared/short").status_code == 404 and anon.get("/shared/" + "x" * 40).status_code == 404
    assert c.delete(f"/shares/{sid}", headers=H).status_code == 200
    assert anon.get(f"/shared/{token}").status_code == 404


def test_share_expires_and_dies_with_the_account(env):
    app, factory, mail = env
    c, _ = sign_in(app, mail)
    p = c.post("/plans", json={"name": "Plan A", "data": PLAN}, headers=H).json()
    t1 = c.post("/shares", json={"plan_id": p["id"], "days": 1}, headers=H).json()["token"]
    t2 = c.post("/shares", json={"plan_id": p["id"]}, headers=H).json()["token"]
    from degreebuddy.db.models import SharedPlan
    with factory() as s:
        row = s.query(SharedPlan).filter_by(token_hash=service.h(t1)).one()
        row.expires_at = service.now() - timedelta(minutes=1); s.commit()
    anon = client(app)
    assert anon.get(f"/shared/{t1}").status_code == 404 and anon.get(f"/shared/{t2}").status_code == 200
    assert c.delete("/me", headers=H).status_code == 200
    assert anon.get(f"/shared/{t2}").status_code == 404
