from __future__ import annotations
import hashlib
import hmac
import os
from degreebuddy.core.env import env
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from sqlalchemy import func, update
from sqlalchemy.orm import Session
from degreebuddy.db.models import AuthSession, LoginToken, School, SharedPlan, User

LINK_MINUTES = 15
SESSION_DAYS = 30
MAX_LINKS_PER_EMAIL_HOUR = 5
MAX_LINKS_PER_IP_HOUR = 300        # a whole campus can share a few addresses; api/limits.py also limits each browser
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$")
_PEPPER = env("DEGREEBUDDY_SECRET") or secrets.token_hex(16)     # per-process unless configured; only used to hash IPs


class AuthError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def now() -> datetime:
    return datetime.now(timezone.utc)


def aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)       # SQLite hands back naive datetimes


def h(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def hash_ip(ip: str) -> str:
    return hmac.new(_PEPPER.encode(), ip.encode(), hashlib.sha256).hexdigest()


def normalize_email(raw: str) -> str:
    e = (raw or "").strip().lower()
    if len(e) > 254 or not EMAIL_RE.match(e):
        raise AuthError(422, "Enter a valid email address.")
    return e


def domain_allowed(email: str, domains) -> bool:
    d = email.rsplit("@", 1)[1]
    return any(d == x or d.endswith("." + x) for x in domains)


def school_for_email(s: Session, email: str) -> School:
    """The school whose email domains match. DEV ONLY: DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL=1 accepts any address for the first school."""
    schools = s.query(School).order_by(School.id).all()
    for sc in schools:
        if domain_allowed(email, sc.config.get("email_domains", [])):
            return sc
    if env("DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL") == "1" and schools:
        return schools[0]
    raise AuthError(422, "Use your school email address to sign in.")


def request_link(s: Session, raw_email: str, ip: str, make_link, mailer) -> None:
    email = normalize_email(raw_email)
    school = school_for_email(s, email)
    since = now() - timedelta(hours=1)
    ip_h = hash_ip(ip or "unknown")
    if s.query(func.count(LoginToken.id)).filter(LoginToken.email == email, LoginToken.created_at > since).scalar() >= MAX_LINKS_PER_EMAIL_HOUR \
            or s.query(func.count(LoginToken.id)).filter(LoginToken.ip_hash == ip_h, LoginToken.created_at > since).scalar() >= MAX_LINKS_PER_IP_HOUR:
        raise AuthError(429, "Too many sign-in requests. Try again in an hour.")
    token = secrets.token_urlsafe(32)
    s.add(LoginToken(token_hash=h(token), email=email, school_id=school.id, ip_hash=ip_h, expires_at=now() + timedelta(minutes=LINK_MINUTES)))
    s.commit()
    mailer.send_login_link(email, make_link(token), LINK_MINUTES)


@dataclass
class NewSession:
    token: str
    user: User


def verify_link(s: Session, token: str) -> NewSession:
    """Consume a one-time link atomically, create the user on first sign-in, and open a session."""
    th = h(token or "")
    row = s.query(LoginToken).filter_by(token_hash=th).one_or_none()
    if row is None or row.used_at is not None or aware(row.expires_at) < now():
        raise AuthError(400, "This sign-in link is invalid or has expired. Request a new one.")
    claimed = s.execute(update(LoginToken).where(LoginToken.id == row.id, LoginToken.used_at.is_(None)).values(used_at=now())).rowcount
    if claimed != 1:                                                  # lost a race with another use of the same link
        s.rollback()
        raise AuthError(400, "This sign-in link is invalid or has expired. Request a new one.")
    user = s.query(User).filter_by(email=row.email).one_or_none()
    if user is None:
        user = User(email=row.email, school_id=row.school_id)
        s.add(user); s.flush()
    user.last_login_at = now()
    raw = secrets.token_urlsafe(32)
    s.add(AuthSession(token_hash=h(raw), user_id=user.id, expires_at=now() + timedelta(days=SESSION_DAYS)))
    s.commit()
    return NewSession(raw, user)


def user_for_session(s: Session, raw: str | None) -> User | None:
    if not raw:
        return None
    row = s.query(AuthSession).filter_by(token_hash=h(raw)).one_or_none()
    if row is None or row.revoked_at is not None or aware(row.expires_at) < now():
        return None
    return s.get(User, row.user_id)


def revoke(s: Session, raw: str | None) -> None:
    if raw:
        s.execute(update(AuthSession).where(AuthSession.token_hash == h(raw), AuthSession.revoked_at.is_(None)).values(revoked_at=now()))
        s.commit()


def revoke_all(s: Session, user: User) -> None:
    s.execute(update(AuthSession).where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None)).values(revoked_at=now()))
    s.commit()


def delete_account(s: Session, user: User) -> None:
    """Removes the user, their sessions, every saved plan (and its history), and their sign-in link records."""
    s.query(LoginToken).filter_by(email=user.email).delete()
    s.query(SharedPlan).filter_by(user_id=user.id).delete()
    s.delete(user)
    s.commit()


def is_admin(email: str) -> bool:
    """Listed in DEGREEBUDDY_ADMIN_EMAILS (comma-separated). Blank or missing means nobody."""
    return email.strip().lower() in {e.strip().lower() for e in (env("DEGREEBUDDY_ADMIN_EMAILS") or "").split(",") if e.strip()}
