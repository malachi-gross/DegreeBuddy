"""Does a `when` / `exempt_if` hold for this student? Tri-state: True / False / None (cannot tell)."""
from __future__ import annotations
import re
from degreebuddy.core.rules import Applicability

_TERM_ORDER = {"winter": 0, "spring": 1, "summer": 2, "fall": 3}


def _term_key(s: str):
    m = re.fullmatch(r"(\d{4})-(spring|summer|fall|winter)", s.strip().lower())
    return (int(m.group(1)), _TERM_ORDER[m.group(2)]) if m else None


def _range_holds(value: str, spec: str) -> bool | None:
    """spec like '2025-fall+' (that term or later) or '2025-fall-' (that term or earlier) or '2025-fall' (exactly)."""
    v = _term_key(value)
    if v is None:
        return None
    spec = spec.strip().lower()
    if spec.endswith("+"):
        k = _term_key(spec[:-1]); return None if k is None else v >= k
    if spec.endswith("-") and len(spec) > 1 and not spec.endswith("--"):
        k = _term_key(spec[:-1]); return None if k is None else v <= k
    k = _term_key(spec)
    return None if k is None else v == k


def evaluate_applicability(a: Applicability | None, student, class_of) -> bool | None:
    if a is None:
        return True
    p = student.profile
    if a.kind == "program":
        if not a.values:
            return None
        if not p.programs:
            return None
        return bool(set(a.values) & p.programs)
    if a.kind == "degree_type":
        if p.degree_type is None or not a.values:
            return None
        return p.degree_type.lower() in {v.lower() for v in a.values}
    if a.kind in ("cohort", "graduation_term"):
        value = p.cohort if a.kind == "cohort" else p.graduation_term
        if value is None or not a.values:
            return None
        results = [_range_holds(value, v) for v in a.values]
        return None if any(r is None for r in results) else any(results)
    if a.kind == "course_taken":
        have = {class_of(e.code) for e in student.enrollments}
        return any(class_of(v) in have for v in a.values) if a.values else None
    # "other": only a human assertion can make it true; absence is unknown, never false
    return True if a.text.lower() in {x.lower() for x in p.assertions} else None
