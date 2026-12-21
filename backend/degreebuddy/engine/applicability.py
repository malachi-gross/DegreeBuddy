"""Does a `when` / `exempt_if` hold for this student? Tri-state: True / False / None (cannot tell)."""
from __future__ import annotations
import re
from degreebuddy.core.rules import Applicability

_TERM_ORDER = {"winter": 0, "spring": 1, "summer": 2, "fall": 3}


def _term_key(s: str):
    m = re.fullmatch(r"(\d{4})-(spring|summer|fall|winter)", s.strip().lower())
    return (int(m.group(1)), _TERM_ORDER[m.group(2)]) if m else None


_SEASONS = "spring|summer|fall|winter"


def _loose_term(text: str):
    """The term a phrase names: 'fall 2025', 'Fall 2025', '2025-fall', or an academic year '2024-2025' (its fall)."""
    m = re.search(rf"\b({_SEASONS})\s+(\d{{4}})\b", text) or None
    if m:
        return int(m.group(2)), _TERM_ORDER[m.group(1)]
    m = re.search(rf"\b(\d{{4}})\s*-\s*({_SEASONS})\b", text)
    if m:
        return int(m.group(1)), _TERM_ORDER[m.group(2)]
    m = re.search(r"\b(\d{4})\s*[-/\u2013]\s*(\d{2}|\d{4})\b", text)
    if m:
        return int(m.group(1)), _TERM_ORDER["fall"]
    return None


def _parse_spec(spec: str):
    """(term, op) for a cohort spec, op one of '>=', '<=', '<', '=='; None when it cannot be read."""
    spec = spec.strip().lower()
    if spec.endswith("+") and _term_key(spec[:-1]):
        return _term_key(spec[:-1]), ">="
    if spec.endswith("-") and not spec.endswith("--") and _term_key(spec[:-1]):
        return _term_key(spec[:-1]), "<="
    if _term_key(spec):
        return _term_key(spec), "=="
    k = _loose_term(spec)
    if k is None:
        return None
    if re.search(r"\b(before|prior to|previous to|earlier than|preceding)\b", spec):
        return k, "<"
    if re.search(r"\b(or earlier|and earlier|or before|and before|through|until)\b", spec):
        return k, "<="
    if re.search(r"\b(or later|and later|or after|and after|onward|onwards|forward|after|since)\b|\+", spec):
        return k, ">="
    return k, "=="


def canonical_cohort(spec: str) -> str | None:
    """The engine's own form ('2025-fall+', '2024-summer-', '2025-fall') for a spec written in the catalog's words; None if unreadable."""
    r = _parse_spec(spec)
    if r is None:
        return None
    (year, season), op = r
    name = {v: k for k, v in _TERM_ORDER.items()}
    if op == "<":
        year, season = (year, season - 1) if season > 0 else (year - 1, 3)
        op = "<="
    return f"{year}-{name[season]}" + {">=": "+", "<=": "-", "==": ""}[op]


def _range_holds(value: str, spec: str) -> bool | None:
    """spec like '2025-fall+' (that term or later), '2025-fall-' (that term or earlier), '2025-fall' (exactly),
    or the catalog's own words: 'fall 2025 or later', 'Fall 2025+', 'before Fall 2023', 'before 2024-2025'.
    None = cannot tell (an unrecognised phrase is never guessed at)."""
    v = _term_key(value)
    r = _parse_spec(spec)
    if v is None or r is None:
        return None
    k, op = r
    return {">=": v >= k, "<=": v <= k, "<": v < k, "==": v == k}[op]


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
