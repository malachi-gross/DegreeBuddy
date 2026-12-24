"""The student's plan as Buddy sees it: the structured snapshot the browser sends, the engine view built from it, and the
simulation of proposed changes. Nothing here writes anything; the browser applies a proposal only when the student says so."""
from __future__ import annotations
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Literal
from pydantic import BaseModel, Field
from degreebuddy.api.student_routes import EnrollmentIn, StudentIn, _copy
from degreebuddy.core.terms import Calendar
from degreebuddy.engine.audit import for_student
from degreebuddy.engine import CatalogView, audit_program, validate_plan

CODE_RE = re.compile(r"^[A-Z&]{1,10} \d{2,4}[A-Z]{0,3}$")


def norm(code: str) -> str:
    return re.sub(r"\s+", " ", (code or "").strip().upper())


class PlanState(BaseModel):
    """What the browser sends with every turn (and again while a turn runs, when the plan changes)."""
    model_config = {"extra": "forbid"}
    edition_id: int
    student: StudentIn
    show_summers: bool = False


class Op(BaseModel):
    """One proposed change. `term` is the plan's term ordinal (0 = the entry term)."""
    model_config = {"extra": "forbid"}
    op: Literal["add", "move", "remove", "set_status", "track", "untrack"]
    code: str | None = Field(default=None, max_length=20)
    term: int | None = Field(default=None, ge=0, le=40)
    status: Literal["completed", "in_progress", "planned"] | None = None
    program: str | None = Field(default=None, max_length=160)


@dataclass
class Applied:
    """The result of simulating ops on a snapshot."""
    state: PlanState
    ops: list[dict] = field(default_factory=list)          # enriched ops for the card
    errors: list[str] = field(default_factory=list)         # reasons an op could not be applied (these stop the proposal)


class PlanContext:
    def __init__(self, cat: CatalogView, state: PlanState, label: str = ""):
        self.cat, self.state, self.label = cat, state, label
        self.cohort = state.student.profile.cohort
        self.cal = Calendar.from_cohort(cat.cfg.terms, self.cohort)

    # ---- views ----
    def record(self):
        return self.state.student.to_record(self.cat.cfg)

    def slots(self, count: int = 14) -> list[dict]:
        return [s.to_dict() for s in self.cal.slots(count)] if self.cal else []

    def slot_label(self, ordinal: int | None) -> str:
        if ordinal is None:
            return ""
        if ordinal < 0:
            return "before college"
        return self.cal.slot(ordinal).label if self.cal else f"term {ordinal}"

    def title(self, code: str) -> str:
        i = self.cat.info(code)
        return i.title if i else ""

    def credits(self, code: str) -> float:
        i = self.cat.info(code)
        return i.credits_min if i else 3.0

    def term_load(self, ordinal: int) -> float:
        return sum(self.credits(e.code) for e in self.state.student.enrollments if e.term == ordinal)

    def next_open_term(self) -> int:
        """The first regular term that is not yet a full load and has nothing finished or underway (a term in progress is not 'next')."""
        enr = self.state.student.enrollments
        for s in self.slots(14):
            started = any(e.term == s["ordinal"] and e.status in ("completed", "in_progress") for e in enr)
            over = self.cal is not None and not self.cal.slot(s["ordinal"]).open_on(date.today())
            if not s["optional"] and not started and not over and self.term_load(s["ordinal"]) < 12:
                return s["ordinal"]
        return 0

    def find(self, code: str) -> EnrollmentIn | None:
        rep = self.cat.rep(code)
        return next((e for e in self.state.student.enrollments if self.cat.rep(e.code) == rep), None)

    def known(self, code: str) -> bool:
        return bool(CODE_RE.match(code)) and self.cat.info(code) is not None

    def program_name(self, slug: str) -> str:
        p = self.cat.programs.get(slug)
        return p.name if p else slug

    # ---- engine ----
    def audit(self, slug: str, state: PlanState | None = None) -> dict:
        st = state or self.state
        return for_student(self.cat, audit_program(self.cat, _copy(st.student.to_record(self.cat.cfg)), slug).to_dict())

    def issues(self, state: PlanState | None = None) -> list[dict]:
        st = state or self.state
        return [i.to_dict() for i in validate_plan(self.cat, st.student.to_record(self.cat.cfg))]

    # ---- simulation ----
    def apply(self, ops: list[Op]) -> Applied:
        st = self.state.model_copy(deep=True)
        out = Applied(st)
        enr = st.student.enrollments
        for o in ops:
            code = norm(o.code) if o.code else None
            if o.op in ("track", "untrack"):
                slug = (o.program or "").strip()
                p = self.cat.programs.get(slug)
                if p is None or p.rules is None:
                    out.errors.append(f"'{slug}' is not a program with checkable rules in this catalog (use list_programs for the exact slug)")
                    continue
                progs = st.student.profile.programs
                if o.op == "track" and slug not in progs:
                    progs.append(slug)
                elif o.op == "untrack" and slug in progs:
                    progs.remove(slug)
                out.ops.append({"op": o.op, "program": slug, "program_name": p.name})
                continue
            if not code or not self.known(code):
                out.errors.append(f"'{o.code}' is not a course in this catalog" + (" (check the code with search_courses)" if o.code else ""))
                continue
            cur = next((e for e in enr if self.cat.rep(e.code) == self.cat.rep(code)), None)
            info = self.cat.info(code)
            base = {"code": code, "title": info.title, "credits": info.credits_min}
            if o.op == "add":
                if cur is not None:
                    out.errors.append(f"{code} is already in the plan ({self.slot_label(cur.term)}); use move instead")
                    continue
                if o.term is None:
                    out.errors.append(f"add {code}: term is required")
                    continue
                if self.cal and o.term > 40:
                    out.errors.append(f"add {code}: term {o.term} is out of range")
                    continue
                enr.append(EnrollmentIn(code=code, term=o.term, status=o.status or "planned"))
                out.ops.append({"op": "add", **base, "term": o.term, "status": o.status or "planned"})
            elif cur is None:
                out.errors.append(f"{code} is not in the plan, so it cannot be {'moved' if o.op == 'move' else 'removed' if o.op == 'remove' else 'updated'}")
            elif o.op == "remove":
                enr.remove(cur)
                out.ops.append({"op": "remove", **base, "from_term": cur.term})
            elif o.op == "move":
                if o.term is None:
                    out.errors.append(f"move {code}: term is required")
                    continue
                out.ops.append({"op": "move", **base, "from_term": cur.term, "term": o.term})
                cur.term = o.term
            elif o.op == "set_status":
                if o.status is None:
                    out.errors.append(f"set_status {code}: status is required")
                    continue
                out.ops.append({"op": "set_status", **base, "term": cur.term, "status": o.status, "from_status": cur.status})
                cur.status = o.status
        st.student.profile.programs = list(st.student.profile.programs)
        return out
