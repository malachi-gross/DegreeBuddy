"""Turn a failed requisite evaluation into a plain list of what is missing and why.

The evaluation tree says *that* something is unmet; this says what the student can do about it:
  not_in_plan   the course is nowhere in the plan
  same_term     it is planned in the same term as the course that needs it (and must come earlier)
  later         it is planned after that term
  grade_low     it was taken, but below the required grade
  not_in_catalog  the rule names a course this catalog does not have
`grades` lists taken courses whose grade is missing, so a minimum grade could not be checked.
Conditions we can never check (permission, standing, ...) go in `unchecked`, never in `missing`.
"""
from __future__ import annotations
from degreebuddy.engine.catalog import CatalogView
from degreebuddy.engine.student import StudentRecord
from degreebuddy.engine.types import NodeResult, Status

_LIVE = (Status.UNSATISFIED, Status.PARTIAL)


def _course_option(cat: CatalogView, student: StudentRecord, leaf: NodeResult, term: int, own: str) -> dict:
    needs = leaf.needs or {}
    code = (needs.get("codes") or [leaf.text])[0]
    info = cat.info(code)
    opt: dict = {"kind": "course", "code": info.code if info else code, "title": info.title if info else "",
                 "min_grade": needs.get("min_grade"), "timing": needs.get("timing") or "before"}
    if info is None:
        opt["why"] = "not_in_catalog"
        return opt
    rep = cat.rep(code)
    hits = [e for e in student.enrollments if cat.rep(e.code) == rep and not (e.term == term and rep == own)]
    if not hits:
        opt["why"] = "not_in_plan"
        return opt
    e = min(hits, key=lambda x: x.term)
    opt["at_term"] = e.term
    if e.term > term:
        opt["why"] = "later"
    elif e.term == term:
        opt["why"] = "same_term"
    else:
        opt["why"] = "grade_low"
        opt["grade"] = e.grade
    return opt


def _leaves(r: NodeResult):
    if r.type in ("all_of", "any_of", "n_of"):
        for c in r.children:
            yield from _leaves(c)
    else:
        yield r


def _option(cat, student, r: NodeResult, term, own) -> dict | None:
    if r.type == "course":
        return _course_option(cat, student, r, term, own)
    if r.type == "select":
        return {"kind": "pool", "text": r.text}
    if r.type == "condition":
        return {"kind": "condition", "ckind": (r.needs or {}).get("kind", "other"), "text": r.text}
    return None


def _grades_needed(result: NodeResult) -> list[dict]:
    """Courses the student has taken (or is taking) that would count, if only we knew the grade met the minimum."""
    out: list[dict] = []
    for leaf in _leaves(result):
        if leaf.type == "course" and leaf.status == Status.UNKNOWN and leaf.basis == "completed" and leaf.codes \
                and any("cannot be compared" in n for n in leaf.notes):
            g = {"code": leaf.codes[0], "min_grade": (leaf.needs or {}).get("min_grade")}
            if g["min_grade"] and g not in out:
                out.append(g)
    return out


def explain_requisites(cat: CatalogView, student: StudentRecord, code: str, term: int, result: NodeResult) -> dict:
    """{"missing": [{"need": "all"|"one"|"n", "n"?, "options": [...]}], "unchecked": [...]} for one planned course."""
    own = cat.rep(code)
    missing: list[dict] = []
    unchecked: list[dict] = []

    def add(need: str, opts: list[dict], n: int | None = None):
        real = [o for o in opts if o and o["kind"] != "condition"]
        for o in opts:
            if o and o["kind"] == "condition" and o not in unchecked:
                unchecked.append(o)
        if real and len(real) == len([o for o in opts if o]):
            item = {"need": need, "options": real}
            if n:
                item["n"] = n
            missing.append(item)

    def walk(r: NodeResult):
        if r.status not in _LIVE and r.status != Status.UNKNOWN:
            return
        if r.type == "all_of":
            for c in r.children:
                walk(c)
        elif r.type in ("any_of", "n_of"):
            live = [k for k in r.children if k.status not in (Status.SATISFIED, Status.NOT_APPLICABLE)]
            if r.status == Status.UNKNOWN:
                for o in (_option(cat, student, k, term, own) for k in _leaves(r)):
                    if o and o["kind"] == "condition" and o not in unchecked:
                        unchecked.append(o)
                return
            opts = [_option(cat, student, k, term, own) for k in live if k.type not in ("all_of", "any_of", "n_of")]
            nested = [k for k in live if k.type in ("all_of", "any_of", "n_of")]
            opts += [_option(cat, student, k, term, own) for g in nested for k in _leaves(g)]
            need = "n" if r.type == "n_of" else "one"
            have = sum(k.status == Status.SATISFIED for k in r.children)
            n = (r.needs or {}).get("n", 1) - have if need == "n" else None
            add(need, opts, n if n and n > 1 else None)
        else:
            o = _option(cat, student, r, term, own)
            if o and o["kind"] == "condition":
                if r.status == Status.UNKNOWN and o not in unchecked:
                    unchecked.append(o)
            elif o and r.status in _LIVE:
                add("all", [o])
    walk(result)
    return {"missing": missing, "unchecked": unchecked, "grades": _grades_needed(result)}
