"""Registration day. A session lists the courses planned for one term in the order to register for them; the student taps
"Got it" or "It's full" for each, and a full class brings up replacements that were already checked against the degree audit.
DegreeBuddy never logs in to the school's portal or enrolls anyone: the student's tap is the record, and every tap is saved at once.
Works without an account: creating a session returns an unguessable token (only its hash is stored)."""
from __future__ import annotations
import re
import secrets
from datetime import timedelta
from typing import Literal
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from degreebuddy.api.student_routes import CatalogCache, StudentIn
from degreebuddy.api.limits import Limit, in_line
from degreebuddy.auth import service
from degreebuddy.core.slots import SWAPS
from degreebuddy.core.terms import Calendar
from degreebuddy.db.models import CatalogEdition, RegistrationSession
from degreebuddy.planner.registration import build_items, summary
from degreebuddy.planner.swap import find_swaps

DAYS = 30


class StartIn(BaseModel):
    model_config = {"extra": "forbid"}
    student: StudentIn
    programs: list[str] = Field(min_length=1, max_length=12)
    term: int = Field(ge=0, le=40)


class TapIn(BaseModel):
    model_config = {"extra": "forbid"}
    code: str = Field(max_length=24)
    action: Literal["got_it", "full", "undo", "skip"]
    version: int


class SwapChoiceIn(BaseModel):
    model_config = {"extra": "forbid"}
    code: str = Field(max_length=24)         # the course that was full
    to: str = Field(max_length=24)           # the replacement chosen
    version: int


def build_router(db, cache: CatalogCache) -> APIRouter:
    r = APIRouter()
    starts = Limit("You have started a lot of sessions this hour. Try again a little later.", browser=20, network=2000, unnamed=20)
    taps = Limit("You have looked up a lot of replacements this hour. Try again a little later.", browser=200, network=6000, unnamed=1000)

    def csrf(x_degreebuddy_csrf: str | None = Header(default=None)):
        if x_degreebuddy_csrf != "1":
            raise HTTPException(403, "missing CSRF header")

    async def looks_up_replacements(request: Request) -> bool:
        """Only "It's full" is heavy; the other taps are saved at once and never wait."""
        try:
            return (await request.json()).get("action") == "full"
        except Exception:  # noqa: BLE001  not valid input: the route itself answers 422
            return False

    def norm(code: str) -> str:
        return re.sub(r"\s+", " ", code.strip().upper())

    def out(x: RegistrationSession) -> dict:
        d = x.data
        return {"version": x.version, "term": d["term"], "term_key": x.term_key, "programs": d["programs"], "items": d["items"],
                "summary": summary(d["items"]), "edition_id": x.edition_id, "expires_at": service.aware(x.expires_at).isoformat()}

    def load(s: Session, token: str, version: int | None = None) -> RegistrationSession:
        x = s.query(RegistrationSession).filter_by(token_hash=service.h(token)).one_or_none() if 10 <= len(token) <= 100 else None
        if x is None or service.aware(x.expires_at) <= service.now():
            raise HTTPException(404, "This registration session was not found or has expired.")
        if version is not None and version != x.version:
            raise HTTPException(409, {"message": "This session changed in another window. Showing the latest.", "session": out(x)})
        return x

    def save(s: Session, x: RegistrationSession, data: dict, event: dict):
        data["history"] = [*data.get("history", []), {**event, "at": service.now().isoformat()}][-200:]
        x.data = data               # reassign: JSON columns do not see in-place edits
        x.version += 1
        x.updated_at = service.now()
        s.commit()

    def record(cat, data):
        return StudentIn.model_validate(data["student"]).to_record(cat.cfg)

    @r.post("/editions/{edition_id}/registration", status_code=201, dependencies=[Depends(csrf), Depends(in_line(SWAPS, starts))])
    def start(edition_id: int, body: StartIn, response: Response, s: Session = Depends(db)):
        response.headers["Cache-Control"] = "no-store"
        ed = s.get(CatalogEdition, edition_id)
        cat = cache.get(s, edition_id)
        missing = [p for p in body.programs if p not in cat.programs]
        if missing:
            raise HTTPException(404, f"unknown program(s): {', '.join(missing)}")
        record_ = body.student.to_record(cat.cfg)
        cal = Calendar.from_cohort(cat.cfg.terms, record_.profile.cohort)
        key = cal.slot(body.term).key if cal is not None else None
        items = build_items(cat, record_, body.programs, body.term, key)
        if not items:
            raise HTTPException(422, "No planned courses in that term to register for.")
        token = secrets.token_urlsafe(24)
        x = RegistrationSession(token_hash=service.h(token), school_id=ed.school_id, edition_id=edition_id, term_key=key,
                                data={"student": body.student.model_dump(), "programs": body.programs, "term": body.term, "items": items, "history": []},
                                expires_at=service.now() + timedelta(days=DAYS))
        s.add(x); s.commit()
        return {**out(x), "token": token}                       # the only time the token is shown

    @r.get("/registration/{token}")
    def read(token: str, response: Response, s: Session = Depends(db)):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        return out(load(s, token))

    @r.post("/registration/{token}/tap", dependencies=[Depends(csrf), Depends(in_line(SWAPS, taps, when=looks_up_replacements))])
    def tap(token: str, body: TapIn, s: Session = Depends(db)):
        x = load(s, token, body.version)
        data = {**x.data, "items": [dict(i) for i in x.data["items"]]}
        item = next((i for i in data["items"] if i["code"] == norm(body.code)), None)
        if item is None:
            raise HTTPException(404, "that course is not in this session")
        if body.action == "got_it":
            item["status"] = "registered"
        elif body.action == "skip":
            item["status"] = "dropped"           # the student leaves it for later; it is reported as unresolved
        elif body.action == "undo":
            item["status"], item["swapped_to"], item["swaps"] = "todo", None, []
            item.pop("wait", None)
        else:                                     # full: work out replacements now, from the plan as it stands
            item["status"] = "full"
            cat = cache.get(s, x.edition_id)
            res = find_swaps(cat, record(cat, data), data["programs"], item["code"], term_key=x.term_key, limit=3)
            item["swaps"] = [w.to_dict() for w in res.swaps]
            item["swap_message"] = res.message
            item["wait"] = res.wait.to_dict()
        save(s, x, data, {"code": item["code"], "action": body.action})
        return out(x)

    @r.post("/registration/{token}/swap", dependencies=[Depends(csrf)])
    def swap(token: str, body: SwapChoiceIn, s: Session = Depends(db)):
        x = load(s, token, body.version)
        data = {**x.data, "items": [dict(i) for i in x.data["items"]], "student": {**x.data["student"]}}
        code, to = norm(body.code), norm(body.to)
        item = next((i for i in data["items"] if i["code"] == code and i["status"] == "full"), None)
        pick = next((w for w in (item or {}).get("swaps", []) if w["code"] == to), None)
        if item is None or pick is None:
            raise HTTPException(422, "that replacement is not one of the checked options for this course")
        data["student"]["enrollments"] = [({**e, "code": to, "credits": None, "override": None} if e["code"] == code and e["term"] == data["term"] else e) for e in data["student"]["enrollments"]]
        item["status"], item["swapped_to"] = "swapped", to
        new = {"code": to, "title": pick["title"], "credits": pick["credits"], "status": "todo", "label": "flexible", "needed": True, "options": 0,
               "dependents": [], "reason": f"Replacement for {code}.", "swaps": [], "swapped_to": None, "replaces": code}
        data["items"].insert(data["items"].index(item) + 1, new)
        save(s, x, data, {"code": code, "action": "swap", "to": to})
        return out(x)

    return r
