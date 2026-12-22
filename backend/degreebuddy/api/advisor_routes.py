"""Buddy, the planning assistant. A signed-in student chats; the model runs a tool loop against the catalog and the rules engine
(see degreebuddy/advisor) and streams text and UI cards back. It can only PROPOSE plan changes; the browser applies them when the
student says so. The plan snapshot never contains the student's name or email and nothing is stored. Disabled (503) unless
ANTHROPIC_API_KEY is set."""
from __future__ import annotations
import os
import threading
import time
import json
import logging
from collections import defaultdict, deque
from typing import Callable, Literal
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session
from degreebuddy.auth import service
from degreebuddy.core.env import env
from degreebuddy.advisor.agent import run_turn
from degreebuddy.advisor.context import PlanState
from degreebuddy.advisor.tools import ToolBox
from degreebuddy.db.models import CatalogEdition, Course, User

log = logging.getLogger("degreebuddy.advisor")
MODEL = env("DEGREEBUDDY_ADVISOR_MODEL", "claude-sonnet-5-5")
PER_HOUR = int(env("DEGREEBUDDY_ADVISOR_PER_HOUR", "30") or 30)

class StreamMsg(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class StreamIn(BaseModel):
    """One conversational turn. `state` is the plan exactly as the page holds it right now; `changes` is a short note of what the
    student edited on the page since the last message."""
    model_config = {"extra": "forbid"}
    messages: list[StreamMsg] = Field(min_length=1, max_length=24)
    state: PlanState
    turn_id: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    changes: str = Field(default="", max_length=800)

    @field_validator("messages")
    @classmethod
    def _last_is_user(cls, v):
        if v[-1].role != "user":
            raise ValueError("last message must be from the student")
        return v


class TurnStates:
    """The latest plan snapshot for each running turn, so tools see edits the student makes while Buddy is working."""
    def __init__(self, ttl: float = 900.0):
        self.ttl, self._d, self._lock = ttl, {}, threading.Lock()

    def set(self, user_id: int, turn_id: str, state: PlanState) -> bool:
        now = time.time()
        with self._lock:
            for k in [k for k, v in self._d.items() if v[2] < now - self.ttl]:
                del self._d[k]
            cur = self._d.get(turn_id)
            if cur is not None and cur[0] != user_id:
                return False
            self._d[turn_id] = (user_id, state, now)
            return True

    def get(self, turn_id: str) -> PlanState | None:
        with self._lock:
            v = self._d.get(turn_id)
            return v[1] if v else None

    def drop(self, turn_id: str):
        with self._lock:
            self._d.pop(turn_id, None)


def default_client():
    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        return None
    import anthropic
    return anthropic.Anthropic(api_key=key, timeout=45.0)


def build_router(db, client_factory: Callable[[], object | None] = default_client, cache=None, session_factory=None) -> APIRouter:
    r = APIRouter()
    turns = TurnStates()
    hits: dict[int, deque] = defaultdict(deque)
    lock = threading.Lock()

    def csrf(x_degreebuddy_csrf: str | None = Header(default=None)):
        if x_degreebuddy_csrf != "1":
            raise HTTPException(403, "missing CSRF header")

    def require_user(s: Session = Depends(db), pf_session: str | None = Cookie(default=None)) -> User:
        u = service.user_for_session(s, pf_session)
        if u is None:
            raise HTTPException(401, "sign in required")
        return u

    @r.get("/advisor/status")
    def status():
        return {"enabled": client_factory() is not None}

    def throttle(user: User):
        now = time.time()
        with lock:
            q = hits[user.id]
            while q and q[0] < now - 3600:
                q.popleft()
            if len(q) >= PER_HOUR:
                raise HTTPException(429, "You have asked a lot of questions this hour. Try again a little later.")
            q.append(now)

    def sse(ev: dict) -> str:
        return "data: " + json.dumps(ev, ensure_ascii=False, default=str) + "\n\n"

    @r.post("/advisor/stream", dependencies=[Depends(csrf)])
    def stream(body: StreamIn, user: User = Depends(require_user)):
        client = client_factory()
        if client is None:
            raise HTTPException(503, "The advisor is not set up on this server yet.")
        if cache is None or session_factory is None:
            raise HTTPException(503, "The advisor is not wired to the catalog on this server.")

        def get_cat(edition_id: int):
            with session_factory() as s:
                ed = s.get(CatalogEdition, edition_id)
                view = cache.get(s, edition_id)          # 404 when the edition is missing or not served
                return view, ed.label

        get_cat(body.state.edition_id)
        with session_factory() as s0:
            school = s0.get(CatalogEdition, body.state.edition_id).school.name
        throttle(user)
        turns.set(user.id, body.turn_id, body.state)

        def describe(code: str, edition_id: int) -> str:
            with session_factory() as s:
                c = s.query(Course).filter_by(edition_id=edition_id, code=code).one_or_none()
                return (c.description or "")[:600] if c else ""

        tb = ToolBox(get_cat, lambda: turns.get(body.turn_id) or body.state, describe)
        msgs = [m.model_dump() for m in body.messages]
        if body.changes.strip():
            msgs[-1]["content"] = f"<plan_changes>{body.changes.strip()}</plan_changes>\n{msgs[-1]['content']}"

        def gen():
            try:
                for ev in run_turn(client, tb, msgs, model=MODEL, school=school):
                    if ev["type"] == "done":            # token counts only: never the conversation, the plan or who asked
                        log.info("buddy turn done: %s", ev.get("usage"))
                    yield sse(ev)
            finally:
                turns.drop(body.turn_id)
        return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})

    @r.post("/advisor/turn/{turn_id}/state", dependencies=[Depends(csrf)])
    def turn_state(turn_id: str, state: PlanState, user: User = Depends(require_user)):
        if not turns.set(user.id, turn_id, state):
            raise HTTPException(403, "not your turn")
        return {"ok": True}

    return r
