from __future__ import annotations
import logging
import os
from typing import Protocol

import requests

log = logging.getLogger("degreebuddy.mail")


class Mailer(Protocol):
    def send_login_link(self, email: str, link: str, minutes: int) -> None: ...


class ConsoleMailer:
    """Development: prints the link instead of sending anything. Never use in production."""
    def send_login_link(self, email: str, link: str, minutes: int) -> None:
        log.warning("DEV MAIL to %s: sign-in link (valid %d min): %s", email, minutes, link)
        print(f"[dev mail] sign-in link for {email} (valid {minutes} min): {link}", flush=True)


class MemoryMailer:
    """Tests: keeps what would have been sent."""
    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    def send_login_link(self, email: str, link: str, minutes: int) -> None:
        self.sent.append((email, link))


class ResendMailer:
    """Production: sends the sign-in email through Resend (https://resend.com)."""
    URL = "https://api.resend.com/emails"

    def __init__(self, api_key: str, sender: str) -> None:
        self.api_key, self.sender = api_key, sender

    def send_login_link(self, email: str, link: str, minutes: int) -> None:
        html = (f"<p>Click to sign in to DegreeBuddy. The link works once and expires in {minutes} minutes.</p>"
                f'<p><a href="{link}">Sign in to DegreeBuddy</a></p>'
                "<p>If you didn't ask for this, you can ignore this email.</p>")
        r = requests.post(self.URL, timeout=15,
                          headers={"Authorization": f"Bearer {self.api_key}"},
                          json={"from": self.sender, "to": [email], "subject": "Your DegreeBuddy sign-in link",
                                "html": html, "text": f"Sign in to DegreeBuddy (expires in {minutes} minutes): {link}"})
        if r.status_code >= 300:
            log.error("Resend refused the sign-in email (%s): %s", r.status_code, r.text[:200])
            raise RuntimeError("could not send the sign-in email")


def default_mailer() -> Mailer:
    """Resend when RESEND_API_KEY is set, otherwise the dev console mailer."""
    key = os.getenv("RESEND_API_KEY")
    if key:
        return ResendMailer(key, os.getenv("MAIL_FROM", "DegreeBuddy <onboarding@resend.dev>"))
    return ConsoleMailer()
