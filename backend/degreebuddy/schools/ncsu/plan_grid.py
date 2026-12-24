"""Rules for the NC State programs whose required courses are printed only as a semester grid.

The first read of the catalog skipped those grids, so these programs had their elective lists (with guessed amounts) and no required courses.
`build` puts the two together: required courses, choices, minimum grades and the credits of each elective come from the grid; which courses
count as each elective comes from the rules already read from the lists below it. Anything it cannot place is said in `ambiguities`."""
from __future__ import annotations
import re
from degreebuddy.platforms.courseleaf import same_course

_AMOUNT = re.compile(r"\d+(?:\.\d+)?")
_GRADE = re.compile(r"\bC-?(?= or (?:higher|better))")
_FILLER = {"elective", "and", "the", "of", "in", "course", "verify", "requirement"}
_SAME = {"laboratory": "lab", "mathematic": "math", "technical": "tech", "science": "science"}
_UNSURE = re.compile(r"count|not stated|placeholder|assumed|Number of", re.I)
WRITING = {"acad", "writing", "research"}


def words(name: str) -> frozenset[str]:
    """What an elective is called, without spelling differences: "Technical Electives" and "Tech Elective" are the same list."""
    out = {re.sub(r"(?<=\w{2})s$", "", w) for w in re.findall(r"[a-z0-9]+", name.lower().replace("academic", "acad"))}
    return frozenset(_SAME.get(w, w) for w in out if w not in _FILLER)


def course(code: str, grade: str | None = None, note: str | None = None) -> dict:
    return {"type": "course", "code": code, **({"min_grade": grade} if grade else {}), **({"note": note} if note else {})}


def group(kind: str, children: list[dict], label: str | None = None) -> dict:
    return children[0] if len(children) == 1 and not label else {"type": kind, "children": children, **({"label": label} if label else {})}


def select(filters: list[dict], exclude=(), **amount) -> dict:
    return {"type": "select", "pool": {"include": filters, **({"exclude": list(exclude)} if exclude else {})}, **amount}


def notes_by_mark(blocks: list[dict]) -> dict[str, str]:
    """Footnotes arrive either as "1", "text", "2", "text" or as "1 text"."""
    out, mark = {}, None
    after = blocks[next(i for i, b in enumerate(blocks) if b["kind"] == "plan"):]
    for item in next((b["items"] for b in after if b["kind"] == "footnotes"), []):      # each table has its own: the first after the grid
        if re.fullmatch(r"\S{1,2}", item):
            mark = item
        elif mark:
            out[mark] = item; mark = None
        elif m := re.match(r"(\S{1,2})\s+(.+)", item):
            out[m.group(1)] = m.group(2)
    return out


def lists_on_page(blocks: list[dict]) -> dict[str, list[tuple]]:
    """{heading: what is printed under it}: (code,) for a course, (code, code) for courses taken together"""
    out: dict[str, list[tuple]] = {}
    head = ""
    for b in blocks:
        if b["kind"] == "heading":
            head = b["text"]
        elif b["kind"] == "table":
            for r in b["rows"]:
                codes = [x for c in r.get("codes") or [] for x in same_course(c)]
                if not codes and r["kind"] == "comment" and (m := re.match(r"(?:or )?([A-Z]{1,5} \d{3}[A-Z]{0,2})\b(?! or higher)", r["text"])):
                    codes = [m.group(1)]                          # a course typed as plain text
                out.setdefault(head, []).extend([(codes[0], *(c[0] for c in r["with_codes"]))] if r.get("with_codes") else [(c,) for c in codes])
    return out


def any_of_these(options: list[tuple]) -> list[dict]:
    options = list(dict.fromkeys(options))
    codes, together = [o[0] for o in options if len(o) == 1], [list(o) for o in options if len(o) > 1]
    return [{**({"codes": codes} if codes else {}), **({"bundles": together} if together else {})}]


def _selects(n: dict):
    if n["type"] == "select":
        yield n
    for c in n.get("children") or []:
        yield from _selects(c)


def _codes(n: dict) -> list[str]:
    return [n["code"]] if n["type"] == "course" else [c for x in n.get("children") or [] for c in _codes(x)]


def _slim(x):
    """Without empty fields, so the stored file stays readable."""
    if isinstance(x, dict):
        return {k: _slim(v) for k, v in x.items() if v not in (None, [], False, "")}
    return [_slim(v) for v in x] if isinstance(x, list) else x


def build(blocks: list[dict], stored: dict, lists: dict[str, list[str]] | None = None, advised: tuple[str, ...] = ()) -> dict:
    """`stored`: the rules read earlier. `lists`: {elective: headings on the page that hold its courses}, where the earlier rules are not right.
    `advised`: electives without a list, which an advisor settles."""
    rows = next(b["rows"] for b in blocks if b["kind"] == "plan")
    marks, page = notes_by_mark(blocks), lists_on_page(blocks)
    years: list[tuple[str, list]] = []
    need: dict[str, dict] = {}          # elective -> how much of it
    seen: dict[frozenset, list] = {}    # the same choice printed in several terms -> how many picks
    doubts: list[str] = []
    done: set[str] = set()

    def said(row):
        texts = [marks[m] for m in row.get("footnotes") or [] if m in marks]
        grade = next((g.group() for t in texts if (g := _GRADE.search(t))), None)
        return grade, " ".join(t for t in texts if not _GRADE.search(t)) or None

    def options(row) -> list[tuple]:
        first = row["codes"][0]
        if row.get("with_codes"):
            return [(first, *(c[0] for c in row["with_codes"]))]
        return [(first,), *((c[0],) for c in row.get("or_codes") or [])]

    def as_node(opts: list[tuple], grade, note):
        return group("any_of", [group("all_of", [course(c, grade) for c in o]) for o in opts]) | ({"note": note} if note else {})

    def choice(opts: list, credits: float | None, grade, note):
        """One pick among `opts`: tuples of courses, or the name of an elective list."""
        key = frozenset(opts)
        if len(opts) > 1 and key in seen:
            seen[key][1] += 1
            seen[key][2] += credits or 0
            return
        slot = [opts, 1, credits or 0, grade, note]
        if len(opts) > 1:
            seen[key] = slot
        years[-1][1].append(slot)

    def elective(row):
        name = next((x for x in need if words(x) == words(row["text"])), row["text"])
        n = need.setdefault(name, {"credits": 0.0, "courses": 0, "grade": None, "note": None})
        n["credits"] += float(m.group()) if (m := _AMOUNT.match(row.get("credits") or "")) else 0
        n["courses"] += 1
        n["grade"], n["note"] = said(row)

    i = 0
    while i < len(rows):
        row = rows[i]; i += 1
        if row["kind"] == "header":
            years.append((row["text"], []))
        elif row["kind"] == "course":
            opts = options(row)
            # "A & B" / "or" / "C & D" on three rows
            while i + 1 < len(rows) and rows[i].get("text") == "or" and rows[i + 1]["kind"] == "course":
                opts += options(rows[i + 1]); i += 2
            grade, note = said(row)
            credits = float(m.group()) if (m := _AMOUNT.match(row.get("credits") or "")) else None
            choice(opts, credits, grade, note)
        elif row["kind"] == "comment":
            text = row["text"]
            if text.startswith("GEP "):
                continue                                          # the General Education Program is checked as a program of its own
            if text.startswith("Both ") and row.get("mentions"):
                if text not in done:
                    done.add(text)
                    for c in row["mentions"]:
                        years[-1][1].append([[(c,)], 1, 0, *said(row)])
                i += 1                                            # the "A or B" row under it says the same
            elif re.match(r"select one\b", text, re.I):
                opts, (grade, note) = [], said(row)
                amount = row.get("credits")
                while i < len(rows) and rows[i].get("indent") and (not rows[i].get("credits") or (not amount and not opts)):
                    sub = rows[i]; i += 1
                    amount = amount or sub.get("credits")
                    g, _ = said(sub)
                    grade = grade or g
                    opts += options(sub) if sub["kind"] == "course" else [sub["text"]]
                if opts:
                    choice(opts, float(m.group()) if (m := _AMOUNT.match(amount or "")) else None, grade, note)
                else:
                    doubts.append(f"“{text}” has no options under it.")
            else:
                elective(row)

    # which courses count as each elective
    kept = [s for s in stored["sections"] if words(s["name"]) != WRITING and s["name"] != "Transfer Sequence"]
    used: set[int] = set()

    def pool(name: str) -> tuple[list[dict], list[dict], list[dict]] | None:
        for given, heads in (lists or {}).items():
            if words(given) == words(name):
                for i, s in enumerate(kept):
                    if any(words(s["name"]) == words(h) for h in heads):
                        used.add(i)
                return any_of_these([c for h in heads for c in page[h]]), [], []
        want = words(name)
        hits = [i for i, s in enumerate(kept) if words(s["name"].split(" - ")[0]) == want] or \
               [i for i, s in enumerate(kept) if want and want < words(s["name"])]
        if not hits:
            heads = [h for h in page if words(h) == want]
            return (any_of_these(page[heads[0]]), [], []) if heads and page[heads[0]] else None
        used.update(hits)
        inc, exc, sub = [], [], []
        for i in hits:
            for n in _selects(kept[i]["root"]):
                inc += n["pool"]["include"]; exc += n["pool"].get("exclude") or []; sub += n.get("sub") or []
            if codes := _codes(kept[i]["root"]):
                inc.append({"codes": codes})
        return inc, exc, sub

    electives = []
    for name, n in need.items():
        if words(name) == WRITING:
            years[0][1].append([[("ENG 101",), ("FLE 101",)], 1, 0, n["grade"], "Transfer students with fewer than 4 credits of college composition take ENG 202 instead."])
            continue
        amount = {"min_credits": n["credits"]} if n["credits"] else {"min_courses": n["courses"]}
        found = None if name in advised else pool(name)
        if found is None:
            if name not in advised:
                doubts.append(f"The page has no course list for “{name}”.")
            root = select([{"by_approval": True, "description": f"{name}: agree the course with your advisor"}], **amount)
        else:
            root = select(found[0], found[1], **amount, **({"sub": found[2]} if found[2] else {}))
        if n["note"] and "no more than" in n["note"]:
            doubts.append(f"Not checked: “{n['note']}”")
        root |= {k: v for k, v in (("min_grade", n["grade"]), ("note", n["note"])) if v}
        electives.append({"name": name, "root": root})

    sections = []
    for year, slots in years:
        nodes = []
        for opts, times, credits, grade, note in slots:
            if any(isinstance(o, str) for o in opts):             # "ISE 520 or a Technical Elective"
                inc = [{"codes": [o[0] for o in opts if not isinstance(o, str)]}] if any(not isinstance(o, str) for o in opts) else []
                for o in opts:
                    if isinstance(o, str):
                        inc += (pool(o) or ([{"by_approval": True, "description": o}],))[0]
                label = " or ".join(o if isinstance(o, str) else o[0] for o in opts)
                sub = []
                for o in opts:                                    # "A minimum of two CE Senior Design Electives are required"
                    if isinstance(o, str) and note and re.search(rf"minimum of two {re.escape(o.rstrip('s'))}s?\b", note):
                        sub.append({"where": pool(o)[0], "min_courses": 2})
                electives.append({"name": label, "root": select(inc, min_credits=credits, **({"sub": sub} if sub else {})) | ({"note": note} if note else {})})
            elif times == 1:
                nodes.append(as_node(opts, grade, note))
            elif times == len(opts):
                nodes += [group("all_of", [course(c, grade) for c in o]) for o in opts]
            else:
                nodes.append(select([{"codes": [o[0] for o in opts]}], min_courses=times) | ({"min_grade": grade} if grade else {}))
        if nodes:
            sections.append({"name": f"{year}: required courses", "root": {"type": "all_of", "children": nodes}})

    rest = []
    for i, s in enumerate(kept):
        guessed = [n for n in _selects(s["root"]) if n.get("min_courses") == 1 and not n.get("min_credits")]
        if i in used:
            continue
        if guessed and any(words(h) == words(s["name"]) for h in page):          # a list with a made-up amount
            doubts.append(f"The page lists “{s['name']}” but the plan never asks for one, so it is left out.")
        else:
            rest.append(s)
    old = [a for a in stored.get("ambiguities") or [] if re.match(r"GEP|Rows marked", a)]
    return _slim({"sections": [*sections, *electives, *rest], "constraints": stored.get("constraints") or [], "advisories": stored.get("advisories") or [],
                  "ambiguities": [*doubts, *old], "confidence": "medium" if not doubts else "low", "total_credits": stored.get("total_credits")})
