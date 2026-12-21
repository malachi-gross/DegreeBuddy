from __future__ import annotations
import logging
from typing import Protocol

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
