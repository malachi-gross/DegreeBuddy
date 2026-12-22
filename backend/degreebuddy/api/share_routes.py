"""Read-only share links. Creating one needs a signed-in student (so links cannot be minted anonymously); reading one needs nothing.
A share is a snapshot: later edits to the plan do not change it, and the owner can revoke it. The response never includes the
owner's identity, only the plan name, its courses and the school."""
from __future__ import annotations
import secrets
from datetime import timedelta
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from degreebuddy.api.account_routes import COOKIE
from degreebuddy.api.plan_data import migrate_plan_data
from degreebuddy.auth import service
from degreebuddy.db.models import Plan, School, SharedPlan, User

MAX_SHARES = 50
DEFAULT_DAYS = 90


class ShareCreate(BaseModel):
    model_config = {"extra": "forbid"}
    plan_id: str = Field(min_length=1, max_length=32)
    days: int = Field(default=DEFAULT_DAYS, ge=1, le=365)


def build_router(db) -> APIRouter:
    r = APIRouter()

    def csrf(x_degreebuddy_csrf: str | None = Header(default=None)):
        if x_degreebuddy_csrf != "1":
            raise HTTPException(403, "missing CSRF header")

    def require_user(s: Session = Depends(db), pf_session: str | None = Cookie(default=None)) -> User:
        u = service.user_for_session(s, pf_session)
        if u is None:
            raise HTTPException(401, "sign in required")
        return u

    def out(x: SharedPlan) -> dict:
        return {"id": x.id, "name": x.name, "created_at": service.aware(x.created_at).isoformat(),
                "expires_at": service.aware(x.expires_at).isoformat() if x.expires_at else None}

    @r.post("/shares", status_code=201, dependencies=[Depends(csrf)])
    def create_share(body: ShareCreate, s: Session = Depends(db), user: User = Depends(require_user)):
        p = s.get(Plan, body.plan_id)
        if p is None or p.user_id != user.id:
            raise HTTPException(404, "plan not found")
        now = service.now()
        live = s.query(SharedPlan).filter(SharedPlan.user_id == user.id).filter((SharedPlan.expires_at.is_(None)) | (SharedPlan.expires_at > now)).count()
        if live >= MAX_SHARES:
            raise HTTPException(409, f"You can have up to {MAX_SHARES} active share links. Remove one first.")
        token = secrets.token_urlsafe(24)
        x = SharedPlan(token_hash=service.h(token), user_id=user.id, school_id=p.school_id, edition_id=p.edition_id, name=p.name,
                       data=p.data, expires_at=now + timedelta(days=body.days))
        s.add(x); s.commit()
        return {**out(x), "token": token}                  # the only time the token is shown

    @r.get("/shares")
    def list_shares(s: Session = Depends(db), user: User = Depends(require_user)):
        return [out(x) for x in s.query(SharedPlan).filter_by(user_id=user.id).order_by(SharedPlan.created_at.desc()).all()]

    @r.delete("/shares/{share_id}", dependencies=[Depends(csrf)])
    def revoke_share(share_id: int, s: Session = Depends(db), user: User = Depends(require_user)):
        x = s.get(SharedPlan, share_id)
        if x is None or x.user_id != user.id:
            raise HTTPException(404, "share not found")
        s.delete(x); s.commit()
        return {"deleted": True}

    @r.get("/shared/{token}")
    def read_share(token: str, response: Response, s: Session = Depends(db)):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        x = s.query(SharedPlan).filter_by(token_hash=service.h(token)).one_or_none() if 10 <= len(token) <= 100 else None
        if x is None or (x.expires_at is not None and service.aware(x.expires_at) <= service.now()):
            raise HTTPException(404, "This link is not valid any more.")       # same answer for unknown, expired and revoked
        school = s.get(School, x.school_id)
        data = {**migrate_plan_data(x.data), "courses": [{k: v for k, v in c.items() if k not in ("override", "grade_floor")} for c in x.data.get("courses", [])]} if isinstance(x.data, dict) else x.data   # overrides and grade confirmations are private
        return {"name": x.name, "data": data, "edition_id": x.edition_id, "school": school.slug if school else None,
                "school_name": school.name if school else None, "shared_at": service.aware(x.created_at).isoformat()}

    return r
