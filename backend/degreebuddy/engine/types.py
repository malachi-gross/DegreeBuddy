"""Engine result types. Evaluation is three-valued (plus not-applicable): the engine never guesses.

  SATISFIED / PARTIAL / UNSATISFIED  — decided from data
  UNKNOWN                            — needs information the engine does not have (permission, approvals, unevaluable text)
  NOT_APPLICABLE                     — a `when` that does not hold, or an `exempt_if` that does
"""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum


class Status(str, Enum):
    SATISFIED = "satisfied"
    PARTIAL = "partial"
    UNSATISFIED = "unsatisfied"
    UNKNOWN = "unknown"
    NOT_APPLICABLE = "not_applicable"


BASIS_ORDER = {"planned": 0, "in_progress": 1, "completed": 2}   # weakest basis wins when combining


def weakest(bases):
    bases = [b for b in bases if b]
    return min(bases, key=BASIS_ORDER.__getitem__) if bases else None


@dataclass
class NodeResult:
    type: str
    status: Status
    label: str | None = None
    text: str = ""
    codes: list[str] = field(default_factory=list)       # courses counted toward this node
    basis: str | None = None                             # weakest basis among counted courses: completed|in_progress|planned
    earned: float = 0.0                                  # progress in credit-equivalents
    weight: float = 0.0
    needs: dict = field(default_factory=dict)            # what is still missing, machine-readable
    notes: list[str] = field(default_factory=list)       # assumptions / caveats shown to the student
    children: list["NodeResult"] = field(default_factory=list)

    def to_dict(self) -> dict:
        d = {"type": self.type, "status": self.status.value, "label": self.label, "text": self.text, "codes": self.codes, "basis": self.basis,
             "earned": round(self.earned, 2), "weight": round(self.weight, 2), "needs": self.needs, "notes": self.notes}
        if self.children:
            d["children"] = [c.to_dict() for c in self.children]
        return d


def all_of_status(statuses: list[Status]) -> Status:
    s = [x for x in statuses if x != Status.NOT_APPLICABLE]
    if not s:
        return Status.NOT_APPLICABLE
    if any(x == Status.UNSATISFIED for x in s):
        return Status.PARTIAL if any(x in (Status.SATISFIED, Status.PARTIAL) for x in s) else Status.UNSATISFIED
    if any(x == Status.PARTIAL for x in s):
        return Status.PARTIAL
    if any(x == Status.UNKNOWN for x in s):
        return Status.UNKNOWN
    return Status.SATISFIED


def any_of_status(statuses: list[Status]) -> Status:
    s = [x for x in statuses if x != Status.NOT_APPLICABLE]
    if not s:
        return Status.NOT_APPLICABLE
    if any(x == Status.SATISFIED for x in s):
        return Status.SATISFIED
    if any(x == Status.UNKNOWN for x in s):
        return Status.UNKNOWN
    if any(x == Status.PARTIAL for x in s):
        return Status.PARTIAL
    return Status.UNSATISFIED
