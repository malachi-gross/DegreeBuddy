import pytest
from degreebuddy.auth import mailer as m


class _Resp:
    def __init__(self, code): self.status_code, self.text = code, "x"


def test_resend_posts_link(monkeypatch):
    seen = {}
    monkeypatch.setattr(m.requests, "post", lambda url, **kw: seen.update(url=url, **kw) or _Resp(200))
    m.ResendMailer("key", "A <a@b.com>").send_login_link("s@unc.edu", "https://x/auth/verify?token=t", 15)
    assert seen["headers"]["Authorization"] == "Bearer key"
    assert seen["json"]["to"] == ["s@unc.edu"] and "token=t" in seen["json"]["html"]


def test_resend_failure_raises(monkeypatch):
    monkeypatch.setattr(m.requests, "post", lambda *a, **k: _Resp(403))
    with pytest.raises(RuntimeError):
        m.ResendMailer("k", "f").send_login_link("s@unc.edu", "l", 15)


def test_default_mailer_choice(monkeypatch):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    assert isinstance(m.default_mailer(), m.ConsoleMailer)
    monkeypatch.setenv("RESEND_API_KEY", "k")
    assert isinstance(m.default_mailer(), m.ResendMailer)
