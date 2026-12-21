"""Validate a whole plan: requisites for every planned course, credit loads, duplicates."""
from __future__ import annotations
from dataclasses import dataclass, field
from degreebuddy.engine.catalog import CatalogView
from degreebuddy.engine.evaluate import enrollment_credits
from degreebuddy.engine.explain import explain_requisites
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


def _name(o: dict) -> str:
    return o["code"] if o["kind"] == "course" else o.get("text", "a course")


def _requisite_message(code: str, why: dict) -> str:
    """One plain sentence about what is missing. Term names are added by the app, which knows them."""
    tails = {"same_term": "is in the same term; it needs to come earlier", "later": "is planned too late; it needs to come earlier",
             "not_in_catalog": "is not in the current catalog"}
    parts = []
    for m in why["missing"]:
        names = [_name(o) for o in m["options"]]
        if m["need"] == "all":
            o = m["options"][0]
            if o["kind"] != "course":
                parts.append(f"{names[0]} is needed")
            elif o["why"] == "grade_low":
                parts.append(f"{names[0]} needs a grade of {o.get('min_grade')} or better")
            else:
                parts.append(f"{names[0]} {tails.get(o['why'], 'is not in your plan yet')}")
        else:
            lead = "one of" if m["need"] == "one" else f"{m.get('n', 2)} of"
            parts.append(f"take {lead} " + (f"{', '.join(names[:-1])} or {names[-1]}" if len(names) > 1 else names[0]) + " first")
    return f"{code}: " + "; ".join(parts) if parts else f"{code}: requisites not met"


def _unknown_message(code: str, r, why: dict) -> str:
    if why["unchecked"]:
        return f"{code}: part of the requisite can't be checked automatically (“{'”, “'.join(o['text'] for o in why['unchecked'][:2])}”); confirm it yourself"
    return f"{code}: requisites cannot be fully checked ({'; '.join(r.notes) or r.text})"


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
                    why = explain_requisites(cat, student, e.code, e.term, r)
                    issues.append(Issue("error", "requisite", e.term, e.code, _requisite_message(e.code, why), {"requisites": r.to_dict(), **why}))
                elif r.status == Status.UNKNOWN:
                    why = explain_requisites(cat, student, e.code, e.term, r)
                    issues.append(Issue("warning", "requisite_unknown", e.term, e.code, _unknown_message(e.code, r, why), {"requisites": r.to_dict(), **why}))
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
