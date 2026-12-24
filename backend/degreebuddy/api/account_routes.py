"""Sign-in, session, and saved-plan routes.

Security model: a random session token in an httpOnly SameSite=Lax cookie (only its hash is stored); every state-changing request
must also carry `X-DegreeBuddy-CSRF: 1` (a custom header forces a CORS preflight, which only the configured app origin passes);
every plan query is filtered by the signed-in user, and someone else's plan id is indistinguishable from a missing one (404).
"""
from __future__ import annotations
import os
from degreebuddy.core.env import env
import secrets
from datetime import datetime
from typing import Literal
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session
from degreebuddy.api.plan_data import CURRENT_VERSION, migrate_plan_data
from degreebuddy.api.limits import Limit, client_ip
from degreebuddy.auth import service
from degreebuddy.auth.mailer import Mailer, default_mailer
from degreebuddy.db.models import CatalogEdition, Plan, PlanVersion, School, User, utcnow

COOKIE = "pf_session"
MAX_PLANS = 20
KEEP_VERSIONS = 20
CODE_OK = __import__("re").compile(r"^[A-Za-z0-9 \-]{2,24}$")


# ------------------------------------------------------------- plan payload
class SubData(BaseModel):
    model_config = {"extra": "forbid"}
    need: str = Field(max_length=24)
    taken: str | None = Field(default=None, max_length=24)


class OverrideData(BaseModel):
    """The student's own override of a course's requisite warnings (stored with the plan; never shared)."""
    model_config = {"extra": "forbid"}
    confirmed: list[str] = Field(default_factory=list, max_length=10)
    substitutes: list[SubData] = Field(default_factory=list, max_length=10)
    dismissed: bool = False
    note: str | None = Field(default=None, max_length=300)


class CourseData(BaseModel):
    model_config = {"extra": "forbid"}
    code: str = Field(max_length=24)
    title: str = Field(max_length=200)
    credits: float = Field(ge=0, le=30)
    term: int = Field(ge=-1, le=40)
    status: Literal["completed", "in_progress", "planned"]
    source: Literal["resident", "by_exam", "transfer", "ap"]
    placeholder: bool = False
    override: OverrideData | None = None
    grade_floor: str | None = Field(default=None, max_length=3)

    @field_validator("code")
    @classmethod
    def _c(cls, v: str) -> str:
        if not CODE_OK.match(v):
            raise ValueError("bad course code")
        return v


class EntryData(BaseModel):
    model_config = {"extra": "forbid"}
    year: int = Field(ge=1990, le=2100)
    season: str = Field(pattern=r"^[a-z]{3,12}$")


class PlanData(BaseModel):
    model_config = {"extra": "forbid"}
    v: int = Field(default=CURRENT_VERSION, ge=1, le=CURRENT_VERSION)     # format version; see plan_data.py
    entry: EntryData
    programs: list[str] = Field(default_factory=list, max_length=12)
    courses: list[CourseData] = Field(default_factory=list, max_length=400)
    showSummers: bool = False


class PlanCreate(BaseModel):
    model_config = {"extra": "forbid"}
    name: str = Field(min_length=1, max_length=80)
    data: PlanData
    edition_id: int | None = None


class PlanUpdate(BaseModel):
    model_config = {"extra": "forbid"}
    base_version: int = Field(ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=80)
    data: PlanData | None = None


class Restore(BaseModel):
    model_config = {"extra": "forbid"}
    base_version: int = Field(ge=1)
    version: int = Field(ge=1)


class EmailIn(BaseModel):
    model_config = {"extra": "forbid"}
    email: str = Field(max_length=254)


class TokenIn(BaseModel):
    model_config = {"extra": "forbid"}
    token: str = Field(min_length=10, max_length=200)


def _plan_out(p: Plan, full: bool = True) -> dict:
    d = {"id": p.id, "name": p.name, "version": p.version, "edition_id": p.edition_id, "catalog_label": p.catalog_label,
         "created_at": service.aware(p.created_at).isoformat(), "updated_at": service.aware(p.updated_at).isoformat()}
    if full:
        d["data"] = migrate_plan_data(p.data)
    return d


def build_router(db, mailer: Mailer | None = None) -> APIRouter:
    r = APIRouter()
    mailer = mailer or default_mailer()
    links = Limit("Too many sign-in requests. Try again in an hour.", browser=10, network=service.MAX_LINKS_PER_IP_HOUR, unnamed=20)
    origin = lambda: env("DEGREEBUDDY_APP_ORIGIN", "http://localhost:3000").rstrip("/")
    secure = lambda: env("DEGREEBUDDY_COOKIE_SECURE", "1") != "0"

    def csrf(x_degreebuddy_csrf: str | None = Header(default=None)):
        if x_degreebuddy_csrf != "1":
            raise HTTPException(403, "missing CSRF header")

    def optional_user(s: Session = Depends(db), pf_session: str | None = Cookie(default=None)) -> User | None:
        return service.user_for_session(s, pf_session)

    def require_user(u: User | None = Depends(optional_user)) -> User:
        if u is None:
            raise HTTPException(401, "sign in required")
        return u

    def own_plan(s: Session, user: User, plan_id: str) -> Plan:
        p = s.get(Plan, plan_id)
        if p is None or p.user_id != user.id:
            raise HTTPException(404, "plan not found")
        return p

    # ---------------------------------------------------------------- auth
    @r.post("/auth/request-link", status_code=202, dependencies=[Depends(csrf), Depends(links)])
    def request_link(body: EmailIn, request: Request, s: Session = Depends(db)):
        try:
            service.request_link(s, body.email, client_ip(request), lambda t: f"{origin()}/auth/verify?token={t}", mailer)
        except service.AuthError as e:
            raise HTTPException(e.status, e.message)
        return {"sent": True, "minutes": service.LINK_MINUTES}

    @r.post("/auth/verify", dependencies=[Depends(csrf)])
    def verify(body: TokenIn, response: Response, s: Session = Depends(db)):
        try:
            ns = service.verify_link(s, body.token)
        except service.AuthError as e:
            raise HTTPException(e.status, e.message)
        response.set_cookie(COOKIE, ns.token, max_age=service.SESSION_DAYS * 86400, httponly=True, samesite="lax", secure=secure(), path="/")
        return {"id": ns.user.id, "email": ns.user.email}

    @r.post("/auth/logout", dependencies=[Depends(csrf)])
    def logout(response: Response, s: Session = Depends(db), pf_session: str | None = Cookie(default=None)):
        service.revoke(s, pf_session)
        response.delete_cookie(COOKIE, path="/")
        return {"ok": True}

    @r.post("/auth/logout-all", dependencies=[Depends(csrf)])
    def logout_all(response: Response, s: Session = Depends(db), user: User = Depends(require_user)):
        service.revoke_all(s, user)
        response.delete_cookie(COOKIE, path="/")
        return {"ok": True}

    @r.get("/auth/session")
    def session_state(s: Session = Depends(db), user: User | None = Depends(optional_user)):
        """Who is signed in, or {"user": null}. Always 200, so signed-out page loads do not log errors."""
        if user is None:
            return {"user": None}
        sc = s.get(School, user.school_id)
        return {"user": {"id": user.id, "email": user.email, "admin": service.is_admin(user.email), "school": {"slug": sc.slug, "name": sc.name}}}

    @r.get("/me")
    def me(s: Session = Depends(db), user: User = Depends(require_user)):
        sc = s.get(School, user.school_id)
        return {"id": user.id, "email": user.email, "school": {"slug": sc.slug, "name": sc.name}}

    @r.delete("/me", dependencies=[Depends(csrf)])
    def delete_me(response: Response, s: Session = Depends(db), user: User = Depends(require_user)):
        service.delete_account(s, user)
        response.delete_cookie(COOKIE, path="/")
        return {"deleted": True}

    # ---------------------------------------------------------------- plans
    @r.get("/plans")
    def list_plans(s: Session = Depends(db), user: User = Depends(require_user)):
        rows = s.query(Plan).filter_by(user_id=user.id).order_by(Plan.updated_at.desc()).all()
        return [_plan_out(p, full=False) for p in rows]

    @r.post("/plans", status_code=201, dependencies=[Depends(csrf)])
    def create_plan(body: PlanCreate, s: Session = Depends(db), user: User = Depends(require_user)):
        if s.query(Plan).filter_by(user_id=user.id).count() >= MAX_PLANS:
            raise HTTPException(409, f"You can keep up to {MAX_PLANS} plans. Delete one first.")
        label = ""
        if body.edition_id is not None:
            ed = s.get(CatalogEdition, body.edition_id)
            if ed is None or ed.school_id != user.school_id:
                raise HTTPException(404, "edition not found")
            label = ed.label
        p = Plan(id=secrets.token_hex(16), user_id=user.id, school_id=user.school_id, edition_id=body.edition_id, catalog_label=label,
                 name=body.name.strip(), data=body.data.model_dump())
        s.add(p); s.commit()
        return _plan_out(p)

    @r.get("/plans/{plan_id}")
    def get_plan(plan_id: str, s: Session = Depends(db), user: User = Depends(require_user)):
        return _plan_out(own_plan(s, user, plan_id))

    def snapshot_and_prune(s: Session, p: Plan):
        s.add(PlanVersion(plan_id=p.id, version=p.version, name=p.name, data=p.data))
        s.flush()
        old = s.query(PlanVersion).filter_by(plan_id=p.id).order_by(PlanVersion.id.desc()).offset(KEEP_VERSIONS).all()
        for v in old:
            s.delete(v)

    def conflict(p: Plan):
        raise HTTPException(409, {"message": "This plan was changed somewhere else.", "current_version": p.version})

    @r.put("/plans/{plan_id}", dependencies=[Depends(csrf)])
    def update_plan(plan_id: str, body: PlanUpdate, s: Session = Depends(db), user: User = Depends(require_user)):
        p = own_plan(s, user, plan_id)
        if body.base_version != p.version:
            conflict(p)
        if body.name is None and body.data is None:
            return _plan_out(p)
        snapshot_and_prune(s, p)
        if body.name is not None:
            p.name = body.name.strip()
        if body.data is not None:
            p.data = body.data.model_dump()
        p.version += 1
        p.updated_at = utcnow()
        s.commit()
        return _plan_out(p)

    @r.delete("/plans/{plan_id}", dependencies=[Depends(csrf)])
    def delete_plan(plan_id: str, s: Session = Depends(db), user: User = Depends(require_user)):
        s.delete(own_plan(s, user, plan_id)); s.commit()
        return {"deleted": True}

    @r.get("/plans/{plan_id}/versions")
    def versions(plan_id: str, s: Session = Depends(db), user: User = Depends(require_user)):
        p = own_plan(s, user, plan_id)
        rows = s.query(PlanVersion).filter_by(plan_id=p.id).order_by(PlanVersion.id.desc()).all()
        return [{"version": v.version, "name": v.name, "saved_at": service.aware(v.saved_at).isoformat(),
                 "courses": len((v.data or {}).get("courses", []))} for v in rows]

    @r.post("/plans/{plan_id}/restore", dependencies=[Depends(csrf)])
    def restore(plan_id: str, body: Restore, s: Session = Depends(db), user: User = Depends(require_user)):
        p = own_plan(s, user, plan_id)
        if body.base_version != p.version:
            conflict(p)
        v = s.query(PlanVersion).filter_by(plan_id=p.id, version=body.version).order_by(PlanVersion.id.desc()).first()
        if v is None:
            raise HTTPException(404, "version not found")
        snapshot_and_prune(s, p)
        p.name, p.data = v.name, migrate_plan_data(v.data)
        p.version += 1
        p.updated_at = utcnow()
        s.commit()
        return _plan_out(p)

    return r
