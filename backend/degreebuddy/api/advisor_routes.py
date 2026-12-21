"""AI advisor chat. A signed-in student asks questions about their plan; the model answers from a summary the app builds
(courses by term, tracked programs, next steps from the audit). The summary never contains the student's name or email, and
nothing is stored. Disabled (503) unless ANTHROPIC_API_KEY is set."""
from __future__ import annotations
import os
import threading
import time
from collections import defaultdict, deque
from typing import Callable, Literal
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from degreebuddy.auth import service
from degreebuddy.core.env import env
from degreebuddy.db.models import User

MODEL = env("DEGREEBUDDY_ADVISOR_MODEL", "claude-sonnet-5-5")
PER_HOUR = int(env("DEGREEBUDDY_ADVISOR_PER_HOUR", "30") or 30)

SYSTEM = """You are DegreeBuddy's planning assistant, helping a college student think through their degree plan at {school}.
You are given a summary of the student's plan and requirement audit. Rules:
- Ground every statement about requirements, courses or prerequisites in that summary. If it is not there, say you do not know and suggest checking the catalog or an advisor. Never invent course codes, requirements or policies.
- DegreeBuddy is an independent tool, not the school and not an official degree audit. For decisions with consequences (dropping, overloading, graduating, transferring credit) tell the student to confirm with their academic advisor.
- Be concise and concrete: short paragraphs or a short list. Name specific courses and terms from the plan when useful.
- Do not ask for or repeat personal information."""


class Msg(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatIn(BaseModel):
    model_config = {"extra": "forbid"}
    messages: list[Msg] = Field(min_length=1, max_length=20)
    context: str = Field(max_length=9000)
    school: str = Field(default="their school", max_length=80)


def default_client():
    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        return None
    import anthropic
    return anthropic.Anthropic(api_key=key, timeout=45.0)


def build_router(db, client_factory: Callable[[], object | None] = default_client) -> APIRouter:
    r = APIRouter()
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

    @r.post("/advisor/chat", dependencies=[Depends(csrf)])
    def chat(body: ChatIn, user: User = Depends(require_user)):
        if body.messages[-1].role != "user":
            raise HTTPException(422, "last message must be from the student")
        client = client_factory()
        if client is None:
            raise HTTPException(503, "The advisor is not set up on this server yet.")
        now = time.time()
        with lock:
            q = hits[user.id]
            while q and q[0] < now - 3600:
                q.popleft()
            if len(q) >= PER_HOUR:
                raise HTTPException(429, "You have asked a lot of questions this hour. Try again a little later.")
            q.append(now)
        system = SYSTEM.format(school=body.school) + "\n\nSTUDENT PLAN SUMMARY\n" + body.context
        try:
            res = client.messages.create(model=MODEL, max_tokens=700, system=system, messages=[m.model_dump() for m in body.messages])
        except Exception:
            raise HTTPException(502, "The advisor could not answer right now. Please try again.")
        text = "".join(getattr(b, "text", "") for b in res.content).strip()
        return {"reply": text or "I could not come up with an answer. Try rephrasing the question."}

    return r
