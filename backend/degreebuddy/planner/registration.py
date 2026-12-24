"""Registration day, pure logic: the order to register in, with a reason for each course, and how a tap changes the list.
No network and no seat data: the order rests on what the plan needs (how far graduation slips, what depends on a course, how many
good swaps exist), so it works the same when a school's seat page is down. The server stores the result; the student's tap is the record."""
from __future__ import annotations
from degreebuddy.core.rules import CourseNode, SelectNode, course_codes, walk
from degreebuddy.engine import CatalogView, StudentRecord
from degreebuddy.planner.swap import flexibility

RANK = {"critical": 0, "watch": 1, "flexible": 2, "unknown": 3}
DONE = ("registered", "swapped", "dropped")


def dependents(cat: CatalogView, student: StudentRecord, code: str) -> list[str]:
    """Other planned courses whose prerequisites or corequisites name `code` (or one of its aliases): they cannot be taken without it."""
    me = {code, cat.rep(code)}
    out = []
    for e in student.enrollments:
        if e.code == code or e.status not in ("planned", "in_progress"):
            continue
        rq = cat.requisites_for(e.code)
        if rq is not None and rq.root is not None and {cat.rep(c) for c in course_codes(rq.root)} & {cat.rep(c) for c in me}:
            out.append(e.code)
    return sorted(set(out))


def plan_links(cat: CatalogView, codes: list[str]) -> dict[str, list[str]]:
    """For each course, the others in `codes` that its prerequisites or corequisites name, whatever term they are in. Every option of "one of
    these" counts. Courses a rule only excludes do not, and neither does a rule that names no course ("any 200-level MATH")."""
    mine: dict[str, list[str]] = {}
    for c in codes:
        mine.setdefault(cat.rep(c), []).append(c)
    out: dict[str, list[str]] = {}
    for code in codes:
        rq, named = cat.requisites_for(code), set()
        for n in walk(rq.root if rq is not None else None):
            if isinstance(n, CourseNode):
                named |= {n.code, *n.aliases, *n.formerly}
            elif isinstance(n, SelectNode):
                named |= {c for f in n.pool.include for c in [*f.codes, *(x for b in f.bundles for x in b)]}
        found = sorted({c for rep in {cat.rep(x) for x in named} for c in mine.get(rep, []) if cat.rep(c) != cat.rep(code)})
        if found:
            out[code] = found
    return out


def _names(codes: list[str]) -> str:
    return ", ".join(codes[:3]) + (" and more" if len(codes) > 3 else "")


def _reason(label: str, needed: bool, deps: list[str], options: int, wait: dict) -> str:
    grad, moves, bits = wait["graduation"], [m["code"] for m in wait["moves"]], []
    if not needed:
        bits.append("Nothing in your plan needs it")
    elif label == "critical":
        bits.append(f"Missing it moves graduation from {grad['from_label']} to {grad['to_label']}" if grad["delayed"] else "Missing it leaves later courses without a prerequisite")
    elif label == "watch":
        bits.append(f"Missing it means moving {_names(moves)}")
    else:
        bits.append(f"It can wait until {wait['to_label']} without moving anything else")
    if needed:
        bits.append(f"{options} replacement{'s' if options != 1 else ''} if it is full" if options else "No replacement course found")
    if deps:
        bits.append(f"{_names(deps)} {'needs' if len(deps) == 1 else 'need'} it first")
    return ". ".join(bits) + "."


def build_items(cat: CatalogView, student: StudentRecord, programs: list[str], term: int, term_key: str | None = None) -> list[dict]:
    """Every planned course in `term`, most important to register for first. Order: graduation risk (Critical, Watch, Flexible), then
    how many planned courses depend on it, then fewest good replacements."""
    flex = {r["code"]: r for r in flexibility(cat, student, programs, term, term_key=term_key)}
    items = []
    for e in student.enrollments:
        if e.term != term or e.status != "planned":
            continue
        info = cat.info(e.code)
        f = flex.get(e.code)
        deps = dependents(cat, student, e.code)
        label = f["label"] if f else "unknown"
        options = f["options"] if f else 0
        items.append({"code": e.code, "title": info.title if info else e.code, "credits": info.credits_min if info else 0,
                      "status": "todo", "label": label, "needed": f["needed"] if f else True, "options": options, "dependents": deps,
                      "reason": _reason(label, f["needed"], deps, options, f["wait"]) if f else "Could not check this one against the catalog.",
                      "swaps": [], "swapped_to": None})
    items.sort(key=lambda i: (RANK[i["label"]], -len(i["dependents"]), i["options"], i["code"]))
    return items


def summary(items: list[dict]) -> dict:
    """Where the day stands. `done` is true once nothing is left to try; a full course with no swap chosen is `unresolved`."""
    todo = [i for i in items if i["status"] == "todo"]
    full = [i for i in items if i["status"] == "full"]
    return {"done": not todo and not full,
            "registered": [i["code"] for i in items if i["status"] == "registered"],
            "swapped": [{"from": i["code"], "to": i["swapped_to"]} for i in items if i["status"] == "swapped"],
            "unresolved": [i["code"] for i in items if i["status"] in ("full", "dropped")],
            "remaining": [i["code"] for i in todo]}
