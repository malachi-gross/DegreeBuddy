from types import SimpleNamespace
from degreebuddy.api import advisor_routes
from degreebuddy.api.app import create_app
from degreebuddy.tests.test_accounts import H, client, env, sign_in  # noqa: F401  (env is a pytest fixture)

BODY = {"messages": [{"role": "user", "content": "What should I take next?"}], "context": "Fall 2027: COMP 110", "school": "Demo U"}


class FakeClaude:
    def __init__(self): self.calls = []
    @property
    def messages(self): return self
    def create(self, **kw):
        self.calls.append(kw)
        return SimpleNamespace(content=[SimpleNamespace(text="Take COMP 210.")])


def app_with(env_, client_obj):
    _, factory, mail = env_
    return create_app(factory, mailer=mail, advisor_client=client_obj), mail


def test_requires_sign_in_and_csrf(env):
    app, mail = app_with(env, FakeClaude())
    c = client(app)
    assert c.post("/advisor/chat", json=BODY, headers=H).status_code == 401
    c, _ = sign_in(app, mail)
    assert c.post("/advisor/chat", json=BODY).status_code == 403


def test_reply_and_privacy(env):
    fake = FakeClaude()
    app, mail = app_with(env, fake)
    c, _ = sign_in(app, mail, "ann@demo.edu")
    r = c.post("/advisor/chat", json=BODY, headers=H)
    assert r.status_code == 200 and r.json()["reply"] == "Take COMP 210."
    sent = fake.calls[0]
    assert "COMP 110" in sent["system"] and "Demo U" in sent["system"]
    assert "ann@demo.edu" not in repr(sent)


def test_disabled_without_key(env, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    _, factory, mail = env
    app = create_app(factory, mailer=mail)
    assert client(app).get("/advisor/status").json() == {"enabled": False}
    c, _ = sign_in(app, mail)
    assert c.post("/advisor/chat", json=BODY, headers=H).status_code == 503


def test_validation_and_rate_limit(env, monkeypatch):
    app, mail = app_with(env, FakeClaude())
    c, _ = sign_in(app, mail)
    assert c.post("/advisor/chat", json={**BODY, "messages": [{"role": "assistant", "content": "hi"}]}, headers=H).status_code == 422
    assert c.post("/advisor/chat", json={**BODY, "context": "x" * 9001}, headers=H).status_code == 422
    monkeypatch.setattr(advisor_routes, "PER_HOUR", 2)
    assert [c.post("/advisor/chat", json=BODY, headers=H).status_code for _ in range(3)] == [200, 200, 429]
