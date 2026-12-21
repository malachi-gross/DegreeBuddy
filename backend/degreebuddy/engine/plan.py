"""Validate a whole plan: requisites for every planned course, credit loads, duplicates."""
from __future__ import annotations
from dataclasses import dataclass, field
from degreebuddy.engine.catalog import CatalogView
from degreebuddy.engine.evaluate import enrollment_credits
from degreebuddy.engine.requisites import check_requisites
from degreebuddy.engine.student import StudentRecord
from degreebuddy.engine.types import Status


@dataclass
class Issue:
    severity: str            # error | warning | info
    kind: str                # requisite | requisite_unknown | credit_load | duplicate | unknown_course
    term: int | None
    code: str | None
    message: str
    detail: dict = field(default_factory=dict)

    def to_dict(self):
        return {"severity": self.severity, "kind": self.kind, "term": self.term, "code": self.code, "message": self.message, "detail": self.detail}


def validate_plan(cat: CatalogView, student: StudentRecord, *, include_completed: bool = False) -> list[Issue]:
    issues: list[Issue] = []
    seen: dict[str, int] = {}
    loads: dict[int, float] = {}
    for e in sorted(student.enrollments, key=lambda e: (e.term, e.code)):
        if e.status == "completed" and not include_completed:
            pass
        elif e.term >= 0:
            info = cat.info(e.code)
            if info is None:
                issues.append(Issue("warning", "unknown_course", e.term, e.code, f"{e.code} is not in the catalog"))
            else:
                r = check_requisites(cat, student, e.code, e.term)
                if r.status in (Status.UNSATISFIED, Status.PARTIAL):
                    issues.append(Issue("error", "requisite", e.term, e.code, f"{e.code}: requisites not met", {"requisites": r.to_dict()}))
                elif r.status == Status.UNKNOWN:
                    issues.append(Issue("warning", "requisite_unknown", e.term, e.code, f"{e.code}: requisites cannot be fully checked ({'; '.join(r.notes) or r.text})", {"requisites": r.to_dict()}))
        rep = cat.rep(e.code)
        info = cat.info(e.code)
        if rep in seen and not (info and info.repeatable):
            issues.append(Issue("warning", "duplicate", e.term, e.code, f"{e.code} appears more than once (first in term {seen[rep]})"))
        seen.setdefault(rep, e.term)
        if e.term >= 0:
            loads[e.term] = loads.get(e.term, 0.0) + enrollment_credits(e, cat)
    for t, cr in sorted(loads.items()):
        info = student.terms.get(t)
        lo, hi = cat.cfg.term_credit_limits
        if info and info.credit_max is not None:
            lo, hi = info.credit_min if info.credit_min is not None else 0.0, info.credit_max
        elif info and info.kind != "regular":
            continue                      # extra terms with no stated limits are not judged
        if cr > hi:
            issues.append(Issue("warning", "credit_load", t, None, f"{cr:g} credits is above the usual maximum of {hi:g}", {"credits": cr}))
        elif cr < lo:
            issues.append(Issue("info", "credit_load", t, None, f"{cr:g} credits is below full-time ({lo:g})", {"credits": cr}))
    return issues
