"""Compact, model-readable views of an audit. The math mirrors frontend/lib/audit.ts (tally / nextSteps) so the numbers Buddy
quotes match the progress banner the student is looking at."""
from __future__ import annotations
import re

_KEYS = ("done", "inprog", "planned", "missing", "unknown")


def _zero() -> dict:
    return dict.fromkeys(_KEYS, 0.0)


def _add(a: dict, b: dict) -> dict:
    for k in _KEYS:
        a[k] += b[k]
    return a


def tally(n: dict) -> dict:
    """Credit-weighted breakdown of a result tree. Choice groups count as one unit using the group's own progress."""
    t = _zero()
    if n["status"] == "not_applicable":
        return t
    kids = n.get("children") or []
    if n["type"] == "all_of" or (kids and n["type"] not in ("any_of", "n_of")):
        for c in kids:
            _add(t, tally(c))
        return t
    w = n["weight"]
    e = min(n["earned"], w)
    if w <= 0:
        return t
    if n["status"] == "unknown":
        t["unknown"] += w               # something here needs a person to confirm it: never counted as done or planned
        return t
    if e > 0:
        t["done" if n.get("basis") == "completed" else "inprog" if n.get("basis") == "in_progress" else "planned"] += e
    rest = w - e
    if rest > 0:
        t["missing"] += rest
    return t


def tally_audit(a: dict) -> dict:
    t = _zero()
    for s in a["sections"]:
        _add(t, tally(s))
    return t


def total(t: dict) -> float:
    return sum(t[k] for k in _KEYS)


def percent(a: dict) -> int | None:
    """The banner's headline: done + in progress + planned, as a share of the requirement. None when the rules are too uncertain to say."""
    if a.get("trust") == "low":
        return None
    t = tally_audit(a)
    tot = total(t)
    p = int(100 * (t["done"] + t["inprog"] + t["planned"]) / tot + 1e-6) if tot else 0
    return min(p, 99) if a.get("to_confirm") or a.get("credits_short") or t["unknown"] > 0 else p      # "100%" is a promise (frontend/lib/audit.ts headline)


def rounded(t: dict) -> dict:
    return {k: round(v, 1) for k, v in t.items()}


_ATTR = re.compile(r"\b[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*:(\*|)")


def clean(s: str) -> str:
    return _ATTR.sub("", s or "")


def _plural(n: int, w: str) -> str:
    return f"{n} {w}{'' if n == 1 else 's'}"


def _step_text(n: dict) -> str:
    needs = n.get("needs") or {}
    if n["type"] == "course":
        return f"Take {n['text']}" + (f" (grade {needs['min_grade']} or better)" if needs.get("min_grade") else "")
    if n["type"] == "select":
        where = clean(re.sub(r"^.*? from ", "", n["text"] or ""))
        sc, cr = int(needs.get("short_courses") or 0), float(needs.get("short_credits") or 0)
        head = f"Take {_plural(sc, 'more course')}" if sc > 0 else f"Take {cr:g} more credits" if cr > 0 else "Finish this requirement"
        return f"{head} from {where}"
    opts = [c["text"] for c in (n.get("children") or []) if c["status"] != "not_applicable" and c.get("text")]
    head = f"Choose {needs.get('n', '')} of" if n["type"] == "n_of" else "Choose one of"
    return f"{head}: {', '.join(opts[:5])}{', ...' if len(opts) > 5 else ''}"


def next_steps(a: dict, limit: int = 12) -> list[dict]:
    """Open requirements in order: {text, where, kind, pool?, exclude?, codes?}. `pool` is the selector a course must match."""
    out: list[dict] = []

    def walk(n: dict, where: str):
        if len(out) >= limit or n["status"] in ("satisfied", "not_applicable", "unknown"):
            return
        kids = n.get("children") or []
        if n["type"] in ("course", "select", "any_of", "n_of") or not kids:
            if n["type"] == "condition":
                return
            needs = n.get("needs") or {}
            step = {"text": _step_text(n), "where": where, "kind": n["type"]}
            if n["type"] == "select" and needs.get("pool"):
                step["pool"], step["exclude"] = needs["pool"], needs.get("exclude") or []
            elif n["type"] == "course":
                step["codes"] = needs.get("codes") or [n["text"]]
            elif kids:
                step["codes"] = [c["text"] for c in kids if c["status"] != "not_applicable" and c["type"] == "course"]
            out.append(step)
            return
        for k in kids:
            walk(k, n.get("label") or where)

    for s in a["sections"]:
        walk(s, s["name"])
    return out


def to_confirm(a: dict) -> list[str]:
    """Things only a person can confirm: unevaluable conditions and unknown requirement nodes."""
    out: list[str] = list(a.get("notes") or [])

    def walk(n: dict):
        if n["status"] == "unknown" and not n.get("children"):
            out.append(n["text"] if n["type"] == "condition" else f"Could not check: {n.get('text') or n.get('label') or 'a requirement'}")
        for c in n.get("children") or []:
            walk(c)

    for s in a["sections"]:
        walk(s)
    return list(dict.fromkeys(out))[:8]


def summary(a: dict, name: str) -> dict:
    """What `get_audit` returns to the model."""
    t = tally_audit(a)
    secs = []
    for s in a["sections"]:
        if s["status"] == "not_applicable":
            continue
        st = tally(s)
        secs.append({"name": s["name"], "status": s["status"], "credits": rounded(st)})
    return {
        "program": a["slug"], "name": name, "status": a["status"], "percent_planned_or_done": percent(a), "credits": rounded(t),
        "credits_counted": a.get("credits_counted"), "credits_required": a.get("credits_required"), "gpa": a.get("gpa"),
        "rules_checked_by_a_person": a.get("trust") == "reviewed", "rules_unreliable": a.get("trust") == "low",
        "sections": secs, "next_steps": [{k: v for k, v in s.items() if k in ("text", "where")} for s in next_steps(a)],
        "needs_a_person_to_confirm": to_confirm(a),
        "constraints_not_met": [c.get("text") for c in a.get("constraints", []) if c.get("status") in ("unsatisfied",) and c.get("kind") != "other"][:6],
    }
