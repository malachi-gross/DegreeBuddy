"""Buddy's tools. Read tools run against the same engine the audit uses; `propose_changes` and `generate_plan` never change
anything, they validate a change and emit a card the student can apply. Every course code a card carries is checked against
the catalog first, so a made-up course cannot reach the student."""
from __future__ import annotations
import json
import uuid
from datetime import date
from dataclasses import dataclass, field
from typing import Callable
from pydantic import ValidationError
from degreebuddy.advisor import audit_summary as A
from degreebuddy.advisor import cards as C
from degreebuddy.advisor.context import Op, PlanContext, PlanState, norm
from degreebuddy.core.slots import PLANNERS, Busy
from degreebuddy.core.rules import Filter, Selector
from degreebuddy.engine import CatalogView, check_requisites
from degreebuddy.engine.explain import explain_requisites
from degreebuddy.engine.pool import bundles_with, match_selector

STATUS_TEXT = {
    "get_plan": "Reading your plan", "get_audit": "Checking your degree progress", "search_courses": "Searching the catalog",
    "get_course": "Looking up the course", "check_requisites": "Checking prerequisites", "requirement_options": "Finding courses that fit",
    "validate_plan": "Checking your plan for problems", "list_programs": "Looking up programs", "generate_plan": "Building a draft plan",
    "propose_changes": "Checking the change against your plan", "show_courses": "Preparing course suggestions", "show_progress": "Preparing your progress",
    "show_term": "Preparing the term", "suggest_replies": "",
}

_OP = {
    "type": "object", "required": ["op"],
    "properties": {
        "op": {"type": "string", "enum": ["add", "move", "remove", "set_status", "track", "untrack"]},
        "code": {"type": "string", "description": "Course code exactly as the catalog writes it, e.g. 'COMP 210'"},
        "term": {"type": "integer", "description": "Term ordinal from get_plan (0 = the entry term). Required for add and move."},
        "status": {"type": "string", "enum": ["completed", "in_progress", "planned"]},
        "program": {"type": "string", "description": "Program slug from list_programs (track / untrack)"},
    },
}

TOOLS: list[dict] = [
    {"name": "get_plan", "description": "The student's plan: entry term, catalog year, tracked programs, every term with its courses, credits and load limits. Call this first in a conversation and again after the student says they changed something.",
     "input_schema": {"type": "object", "properties": {}}},
    {"name": "get_audit", "description": "Degree progress for one tracked program: percent, credits done/in progress/planned/missing, each requirement section, and the open next steps. Use before recommending courses so you know what is actually left.",
     "input_schema": {"type": "object", "required": ["program"], "properties": {"program": {"type": "string", "description": "Program slug from get_plan or list_programs"}}}},
    {"name": "search_courses", "description": "Search the catalog by text (code or title), subject, level and attribute. Returns real courses only.",
     "input_schema": {"type": "object", "properties": {"q": {"type": "string"}, "subject": {"type": "string", "description": "Subject code such as COMP"}, "level": {"type": "integer", "description": "1 for 100-level ... 5 for 500 and above"}, "attribute": {"type": "string", "description": "Catalog attribute, e.g. a gen-ed category"}, "limit": {"type": "integer", "description": "Default 15, max 30"}}}},
    {"name": "get_course", "description": "One course: title, credits, description, requisites, attributes, and whether the student's prerequisites are met by a given term.",
     "input_schema": {"type": "object", "required": ["code"], "properties": {"code": {"type": "string"}, "term": {"type": "integer", "description": "Term to check prerequisites for (default: the next open term)"}}}},
    {"name": "check_requisites", "description": "Would this course's prerequisites be met if taken in this term? Says exactly what is missing.",
     "input_schema": {"type": "object", "required": ["code", "term"], "properties": {"code": {"type": "string"}, "term": {"type": "integer"}}}},
    {"name": "requirement_options", "description": "Courses that would satisfy an open requirement, ranked with prerequisite-ready ones first and flagged when they also help another tracked program. Pick the requirement by its number from get_audit's next_steps (1-based) or by a phrase from its text.",
     "input_schema": {"type": "object", "required": ["program"], "properties": {"program": {"type": "string"}, "step": {"type": "integer", "description": "1-based index into next_steps"}, "match": {"type": "string", "description": "A phrase from the requirement text or section name"}, "term": {"type": "integer"}}}},
    {"name": "validate_plan", "description": "Every prerequisite, duplicate and credit-load problem in the plan right now.",
     "input_schema": {"type": "object", "properties": {}}},
    {"name": "list_programs", "description": "Majors, minors and gen-ed programs in this catalog (slug, name, kind). Filter with q.",
     "input_schema": {"type": "object", "properties": {"q": {"type": "string"}, "kind": {"type": "string"}}}},
    {"name": "generate_plan", "description": "Run the auto-planner for the tracked programs and show the result as a proposal the student can apply. Use when the student wants a whole plan or a full re-plan, not for one or two course changes.",
     "input_schema": {"type": "object", "properties": {"load": {"type": "string", "enum": ["light", "balanced", "fast"]}, "summers": {"type": "string", "enum": ["no", "avoid", "use"]}, "regular_terms": {"type": "integer"}, "keep_planned": {"type": "boolean", "description": "Keep courses the student already placed (default true)"}}}},
    {"name": "propose_changes", "description": "Propose edits to the plan: add, move, remove, change status, track or untrack a program. Nothing changes until the student presses Apply on the card. The change is checked first; if it would create a prerequisite or load error you get the errors back and no card is shown, so fix and call again.",
     "input_schema": {"type": "object", "required": ["title", "ops"], "properties": {"title": {"type": "string", "description": "Short card title, e.g. 'Move COMP 301 earlier'"}, "reason": {"type": "string", "description": "One or two sentences on why this helps"}, "ops": {"type": "array", "items": _OP, "maxItems": 40}}}},
    {"name": "show_courses", "description": "Show 1 to 8 courses as cards in the chat, each with a short reason and an Add button. Use this when recommending courses instead of listing them in text.",
     "input_schema": {"type": "object", "required": ["courses"], "properties": {"title": {"type": "string"}, "term": {"type": "integer", "description": "Term the Add button targets (default: next open term)"}, "courses": {"type": "array", "maxItems": 8, "items": {"type": "object", "required": ["code"], "properties": {"code": {"type": "string"}, "why": {"type": "string"}}}}}}},
    {"name": "show_progress", "description": "Show a progress card (percent, bar, next steps) for tracked programs. Omit programs for all tracked.",
     "input_schema": {"type": "object", "properties": {"programs": {"type": "array", "items": {"type": "string"}}}}},
    {"name": "show_term", "description": "Show one term of the plan as a card (courses, credits, load).",
     "input_schema": {"type": "object", "required": ["term"], "properties": {"term": {"type": "integer"}}}},
    {"name": "suggest_replies", "description": "Offer up to 3 short follow-up buttons the student can tap. Call at most once, at the end of your answer.",
     "input_schema": {"type": "object", "required": ["replies"], "properties": {"replies": {"type": "array", "maxItems": 3, "items": {"type": "string"}}}}},
]
TOOLS[-1] = {**TOOLS[-1], "cache_control": {"type": "ephemeral"}}      # tool definitions are the stable prefix of every call


@dataclass
class ToolOut:
    result: dict | list
    cards: list[dict] = field(default_factory=list)
    is_error: bool = False


def err(msg: str) -> ToolOut:
    return ToolOut({"error": msg}, is_error=True)


class ToolBox:
    """One per turn. `get_state` returns the latest snapshot (the browser may update it while the turn runs)."""

    def __init__(self, get_cat: Callable[[int], tuple[CatalogView, str]], get_state: Callable[[], PlanState], describe: Callable[[str, int], str] = lambda c, e: ""):
        self._get_cat, self._get_state, self._describe = get_cat, get_state, describe
        self._seen_rev = None
        self.proposals: dict[str, dict] = {}

    def ctx(self) -> PlanContext:
        st = self._get_state()
        cat, label = self._get_cat(st.edition_id)
        return PlanContext(cat, st, label)

    def run(self, name: str, args: dict) -> ToolOut:
        fn = getattr(self, "t_" + name, None)
        if fn is None:
            return err(f"unknown tool {name}")
        try:
            ctx = self.ctx()
            out = fn(ctx, **(args or {}))
        except TypeError as e:
            return err(f"bad arguments for {name}: {e}")
        except ValidationError as e:
            return err("invalid arguments: " + "; ".join(x["msg"] for x in e.errors()[:3]))
        rev = json.dumps(self._get_state().student.model_dump(mode="json"), sort_keys=True)
        if self._seen_rev is not None and rev != self._seen_rev and isinstance(out.result, dict):
            out.result["note"] = "The student edited their plan since your last tool call; this reflects the latest plan."
        self._seen_rev = rev
        return out

    # ------------------------------------------------------------------ read tools
    def _terms(self, ctx: PlanContext) -> list[dict]:
        used = [e.term for e in ctx.state.student.enrollments if e.term >= 0]
        last = max([ctx.next_open_term() + 2, *used, 7])
        out = []
        for s in ctx.slots(last + 1):
            cs = [e for e in ctx.state.student.enrollments if e.term == s["ordinal"]]
            if s["optional"] and not cs and not ctx.state.show_summers:
                continue
            out.append({"term": s["ordinal"], "label": s["label"], "credits": ctx.term_load(s["ordinal"]), "credit_range": [s["credit_min"], s["credit_max"]],
                        "optional": s["optional"], "courses": [{"code": e.code, "title": ctx.title(e.code), "credits": ctx.credits(e.code), "status": e.status} for e in cs]})
        return out

    def t_get_plan(self, ctx: PlanContext) -> ToolOut:
        st = ctx.state.student
        before = [{"code": e.code, "title": ctx.title(e.code), "credits": ctx.credits(e.code), "status": e.status} for e in st.enrollments if e.term < 0]
        return ToolOut({
            "school_catalog": ctx.label, "entry": ctx.cohort, "next_open_term": ctx.next_open_term(),
            "tracked_programs": [{"slug": p, "name": ctx.program_name(p)} for p in st.profile.programs],
            "credit_before_college": before, "terms": self._terms(ctx),
            "free_elective_credits_unassigned": st.unassigned_credits,
            "total_course_credits": sum(ctx.credits(e.code) for e in st.enrollments),
            "degree_credits": ctx.cat.cfg.public().get("degree_credits"),
        })

    def t_get_audit(self, ctx: PlanContext, program: str) -> ToolOut:
        if program not in ctx.cat.programs or ctx.cat.programs[program].rules is None:
            return err(f"'{program}' has no checkable rules in this catalog. Use list_programs.")
        return ToolOut(A.summary(ctx.audit(program), ctx.program_name(program)))

    def t_search_courses(self, ctx: PlanContext, q: str = "", subject: str = "", level: int = 0, attribute: str = "", limit: int = 15) -> ToolOut:
        limit = max(1, min(int(limit or 15), 30))
        terms = [t for t in (q or "").lower().split() if t]
        subj = (subject or "").upper().strip()
        have = {ctx.cat.rep(e.code): e.term for e in ctx.state.student.enrollments}
        out = []
        for code in sorted(ctx.cat.courses):
            i = ctx.cat.courses[code]
            if subj and subj not in i.subjects:
                continue
            if level and not ((i.level or 0) // 100 == level or (level >= 5 and (i.level or 0) >= 500)):
                continue
            if attribute and attribute.lower() not in json.dumps(i.attributes).lower():
                continue
            hay = f"{code} {i.title}".lower()
            if terms and not all(t in hay for t in terms):
                continue
            rep = ctx.cat.rep(code)
            out.append({"code": code, "title": i.title, "credits": i.credits_min if i.credits_min == i.credits_max else [i.credits_min, i.credits_max],
                        **({"in_plan": ctx.slot_label(have[rep])} if rep in have else {})})
            if len(out) >= limit:
                break
        return ToolOut({"count": len(out), "courses": out, "note": "capped" if len(out) >= limit else ""})

    def _ready(self, ctx: PlanContext, code: str, term: int) -> tuple[bool | None, list[str]]:
        try:
            r = check_requisites(ctx.cat, ctx.record(), code, term)
        except Exception:
            return None, []
        if r.status.value == "satisfied":
            return True, []
        ex = explain_requisites(ctx.cat, ctx.record(), code, term, r)
        needs = []
        for m in ex["missing"]:
            names = [o.get("code") or o.get("text") for o in m["options"] if o]
            needs.append(("one of " if m["need"] != "all" else "") + ", ".join(n for n in names if n)[:120])
        unchecked = [u.get("text") for u in ex["unchecked"] if u.get("text")]
        grades = [f"your grade in {g['code']} (needs {g['min_grade']} or better) is not entered" for g in ex.get("grades", []) if g.get("code")]
        if r.status.value == "unknown" and not needs:
            return None, (grades + unchecked)[:3]
        return False, needs[:4]

    def _first_ready(self, ctx: PlanContext, code: str, start: int) -> tuple[int, bool | None, list[str]]:
        """The earliest regular term from `start` where the course's prerequisites are met; else `start` with what is missing."""
        first = self._ready(ctx, code, start)
        if first[0] is not False:
            return start, first[0], first[1]
        for s in ctx.slots(start + 8)[start + 1:]:
            if s["optional"]:
                continue
            r = self._ready(ctx, code, s["ordinal"])
            if r[0] is True:
                return s["ordinal"], True, []
        return start, False, first[1]

    def t_get_course(self, ctx: PlanContext, code: str, term: int | None = None) -> ToolOut:
        code = norm(code)
        i = ctx.cat.info(code)
        if i is None:
            return err(f"{code} is not in this catalog")
        t = ctx.next_open_term() if term is None else term
        ready, needs = self._ready(ctx, i.code, t)
        return ToolOut({"code": i.code, "title": i.title, "credits": [i.credits_min, i.credits_max], "attributes": i.attributes,
                        "requisites": i.requisites_text or "none listed", "description": self._describe(i.code, ctx.state.edition_id),
                        "checked_for_term": ctx.slot_label(t), "prerequisites_met": ready, "missing": needs})

    def t_check_requisites(self, ctx: PlanContext, code: str, term: int) -> ToolOut:
        code = norm(code)
        if ctx.cat.info(code) is None:
            return err(f"{code} is not in this catalog")
        ready, needs = self._ready(ctx, code, term)
        return ToolOut({"code": code, "term": ctx.slot_label(term), "prerequisites_met": ready, "missing": needs,
                        "unknown": ready is None})

    def _open_selectors(self, ctx: PlanContext, slugs: list[str]) -> dict[str, list[tuple[str, Selector, list[str]]]]:
        out: dict[str, list] = {}
        for slug in slugs:
            if slug not in ctx.cat.programs or ctx.cat.programs[slug].rules is None:
                continue
            steps = A.next_steps(ctx.audit(slug), 30)
            items = []
            for s in steps:
                if s.get("pool"):
                    try:
                        items.append((s["text"], Selector(include=[Filter(**f) for f in s["pool"]], exclude=[Filter(**f) for f in s.get("exclude", [])]), []))
                    except Exception:
                        continue
                elif s.get("codes"):
                    items.append((s["text"], None, s["codes"]))
            out[slug] = items
        return out

    def t_requirement_options(self, ctx: PlanContext, program: str, step: int | None = None, match: str = "", term: int | None = None) -> ToolOut:
        if program not in ctx.cat.programs or ctx.cat.programs[program].rules is None:
            return err(f"'{program}' has no checkable rules in this catalog.")
        steps = A.next_steps(ctx.audit(program), 40)
        pick = None
        if step and 1 <= step <= len(steps):
            pick = steps[step - 1]
        elif match:
            pick = next((s for s in steps if match.lower() in (s["text"] + " " + s["where"]).lower()), None)
        if pick is None:
            return err("no open requirement matches; call get_audit and use a step number from next_steps (1-based)")
        have = {ctx.cat.rep(e.code) for e in ctx.state.student.enrollments}
        cands: list[str] = []
        packs: dict[str, list[str]] = {}          # courses that count only together with another (lecture + lab): code -> partners
        if pick.get("pool"):
            sel = Selector(include=[Filter(**f) for f in pick["pool"]], exclude=[Filter(**f) for f in pick.get("exclude", [])])
            for c in sorted(ctx.cat.courses):
                if ctx.cat.rep(c) in have:
                    continue
                if match_selector(sel, ctx.cat.courses[c], ctx.cat):
                    cands.append(c)
                elif bs := bundles_with(sel, c, ctx.cat):
                    cands.append(c)
                    packs[c] = sorted({x for b in bs for x in b if ctx.cat.rep(x) != ctx.cat.rep(c)})
        elif pick.get("codes"):
            cands = [c for c in pick["codes"] if ctx.cat.info(c) and ctx.cat.rep(c) not in have]
        t = ctx.next_open_term() if term is None else term
        others = {s: v for s, v in self._open_selectors(ctx, [p for p in ctx.state.student.profile.programs if p != program]).items()}
        rows = []
        for c in cands[:60]:
            i = ctx.cat.courses.get(c) or ctx.cat.info(c)
            tt, ready, needs = self._first_ready(ctx, c, t) if len(rows) < 25 else (t, *self._ready(ctx, c, t))
            also = [ctx.program_name(s) for s, items in others.items() if any((sel is not None and match_selector(sel, i, ctx.cat)) or c in codes for _, sel, codes in items)]
            rows.append({"code": c, "title": i.title, "credits": i.credits_min, "ready_in": ctx.slot_label(tt) if ready else None, "ready": ready, "missing": needs if not ready else [], "also_helps": also, "level": i.level or 0,
                         **({"counts_only_with": packs[c]} if c in packs else {})})
        rows.sort(key=lambda r: (r["ready"] is not True, -len(r["also_helps"]), r["level"]))
        for r in rows:
            r.pop("level")
        return ToolOut({"requirement": pick["text"], "section": pick["where"], "searched_from": ctx.slot_label(t), "total_matches": len(cands),
                        "courses": rows[:15]})

    def t_validate_plan(self, ctx: PlanContext) -> ToolOut:
        iss = ctx.issues()
        return ToolOut({"errors": sum(i["severity"] == "error" for i in iss), "warnings": sum(i["severity"] == "warning" for i in iss),
                        "issues": [{"severity": i["severity"], "term": ctx.slot_label(i["term"]) if i["term"] is not None else None, "message": i["message"]} for i in iss if i["severity"] != "info"][:25]})

    def t_list_programs(self, ctx: PlanContext, q: str = "", kind: str = "") -> ToolOut:
        ql = (q or "").lower()
        rows = [{"slug": p.slug, "name": p.name, "kind": p.kind} for p in ctx.cat.programs.values()
                if p.rules is not None and (not kind or p.kind == kind) and (not ql or ql in p.name.lower() or ql in p.slug)]
        return ToolOut({"count": len(rows), "programs": rows[:30]})

    # ------------------------------------------------------------------ proposals
    def _progress(self, ctx: PlanContext, after: PlanState) -> list[dict]:
        out = []
        slugs = list(dict.fromkeys([*ctx.state.student.profile.programs, *after.student.profile.programs]))
        for slug in slugs:
            if slug not in ctx.cat.programs or ctx.cat.programs[slug].rules is None:
                continue
            if ctx.cat.programs[slug].trust == "low":        # no percentage to compare
                continue
            b = A.percent(ctx.audit(slug)) if slug in ctx.state.student.profile.programs else 0
            a = A.percent(ctx.audit(slug, after)) if slug in after.student.profile.programs else 0
            out.append({"slug": slug, "name": ctx.program_name(slug), "before": b, "after": a})
        return out

    def _present(self, ctx: PlanContext, title: str, reason: str, ops: list[Op], source: str = "propose") -> ToolOut:
        res = ctx.apply(ops)
        if res.errors:
            return err("; ".join(res.errors[:6]))
        if not res.ops:
            return err("nothing to change")
        before, after = ctx.issues(), ctx.issues(res.state)
        key = lambda i: (i["kind"], i["code"], i["term"], i["message"])        # noqa: E731
        bset, aset = {key(i) for i in before if i["severity"] == "error"}, {key(i) for i in after if i["severity"] == "error"}
        new_err = [i for i in after if i["severity"] == "error" and key(i) not in bset]
        if new_err and source == "propose":
            return ToolOut({"ok": False, "no_card_shown": True, "new_errors": [{"term": ctx.slot_label(i["term"]) if i["term"] is not None else None, "message": i["message"]} for i in new_err[:8]],
                            "hint": "This change would break the plan. Fix it (for example add the missing prerequisite earlier) and call propose_changes again, or explain the tradeoff to the student."}, is_error=False)
        warn = [C.Issue(severity="warning", message=i["message"]) for i in after if i["severity"] in ("warning", "error") and key(i) not in {key(x) for x in before}][:6]
        terms = {}
        for o in res.ops:
            for k in ("term", "from_term"):
                if o.get(k) is not None:
                    terms[str(o[k])] = ctx.slot_label(o[k])
        pid = uuid.uuid4().hex[:10]
        card = C.PlanChangeCard(id=pid, title=title[:120], reason=(reason or "")[:600], ops=res.ops, terms=terms, progress=self._progress(ctx, res.state),
                                issues=warn, resolved=len(bset - aset))
        self.proposals[pid] = {"ops": res.ops}
        return ToolOut({"ok": True, "card_shown": True, "applies_only_when_student_presses_apply": True, "changes": len(res.ops),
                        "progress": card.progress, "resolved_problems": card.resolved, "warnings": [w.message for w in warn]}, cards=[C.dump(card)])

    def t_propose_changes(self, ctx: PlanContext, title: str, ops: list[dict], reason: str = "") -> ToolOut:
        parsed = [Op(**o) for o in ops]
        return self._present(ctx, title, reason, parsed)

    def t_generate_plan(self, ctx: PlanContext, load: str = "balanced", summers: str = "avoid", regular_terms: int = 8, keep_planned: bool = True) -> ToolOut:
        try:
            from degreebuddy.planner import PlanOptions, generate_plan
        except ImportError:
            return err("the auto-planner is not installed on this server")
        progs = list(ctx.state.student.profile.programs)
        if not progs:
            return err("no tracked programs yet; track a major or minor first (propose_changes with op 'track')")
        unsure = [ctx.program_name(p) for p in progs if p in ctx.cat.programs and ctx.cat.programs[p].trust == "low"]
        if unsure:
            return err(f"cannot auto-plan {', '.join(unsure)}: its requirements were not read reliably. Point the student to the official catalog page and their advisor.")
        try:
            with PLANNERS.held(wait_s=20):                    # the same line as the Auto-plan button
                res = generate_plan(ctx.cat, ctx.record(), progs, PlanOptions(regular_terms=max(1, min(int(regular_terms), 12)), summers=summers, load=load, lock_planned=bool(keep_planned), time_limit_s=12.0, today=date.today()))
        except Busy:
            return err("a lot of students are planning right now; ask the student to try again in a minute")
        except ValueError as e:
            return err(str(e))
        if res.status in ("error", "infeasible"):
            return ToolOut({"status": res.status, "message": res.message})
        have = {ctx.cat.rep(e.code) for e in ctx.state.student.enrollments}
        ops, seen = [], set(have)
        for i in res.items:
            if i.kind == "course" and i.code and i.term >= 0 and ctx.cat.rep(i.code) not in seen and ctx.known(i.code):
                seen.add(ctx.cat.rep(i.code))
                ops.append(Op(op="add", code=i.code, term=i.term))
        ops = ops[:60]
        free = sum(1 for i in res.items if i.kind == "free_elective")
        out = self._present(ctx, "Draft plan from the auto-planner", res.message[:400] or "Courses placed term by term to finish your tracked programs.", ops, source="generate") if ops else ToolOut({"note": "nothing to add"})
        if isinstance(out.result, dict):
            out.result.update({"planner_status": res.status, "terms_used": res.terms_used, "skipped": res.skipped[:5], "free_elective_slots_not_included": free})
        return out

    # ------------------------------------------------------------------ cards
    def t_show_courses(self, ctx: PlanContext, courses: list[dict], title: str = "", term: int | None = None) -> ToolOut:
        t = ctx.next_open_term() if term is None else term
        have = {ctx.cat.rep(e.code): e.term for e in ctx.state.student.enrollments}
        tracked = [p for p in ctx.state.student.profile.programs]
        sels = self._open_selectors(ctx, tracked)
        items, bad = [], []
        for c in courses[:8]:
            code = norm(c.get("code", ""))
            i = ctx.cat.info(code)
            if i is None:
                bad.append(code)
                continue
            tt, ready, needs = self._first_ready(ctx, i.code, t)
            counts = [ctx.program_name(s) for s, its in sels.items() if any((sel is not None and match_selector(sel, i, ctx.cat)) or i.code in codes for _, sel, codes in its)]
            rep = ctx.cat.rep(i.code)
            items.append(C.CourseItem(code=i.code, title=i.title, credits=i.credits_min, why=str(c.get("why", ""))[:240], counts_for=counts, term=tt, term_label=ctx.slot_label(tt), ready=ready, needs=needs,
                                      in_plan=ctx.slot_label(have[rep]) if rep in have else None))
        if bad and not items:
            return err(f"not in this catalog: {', '.join(bad)}. Use search_courses to find the right codes.")
        card = C.CourseListCard(title=title[:120], term=t, term_label=ctx.slot_label(t), items=items)
        return ToolOut({"card_shown": True, "shown": [i.code for i in items], "dropped_not_in_catalog": bad}, cards=[C.dump(card)])

    def t_show_progress(self, ctx: PlanContext, programs: list[str] | None = None) -> ToolOut:
        slugs = [p for p in (programs or ctx.state.student.profile.programs) if p in ctx.cat.programs and ctx.cat.programs[p].rules is not None][:5]
        if not slugs:
            return err("no tracked programs to show")
        items = []
        for slug in slugs:
            a = ctx.audit(slug)
            items.append(C.ProgressItem(slug=slug, name=ctx.program_name(slug), percent=A.percent(a), status=a["status"], credits=A.rounded(A.tally_audit(a)),
                                        next=[s["text"] for s in A.next_steps(a, 3)]))
        return ToolOut({"card_shown": True}, cards=[C.dump(C.ProgressCard(items=items))])

    def t_show_term(self, ctx: PlanContext, term: int) -> ToolOut:
        slots = ctx.slots(max(term + 1, 1))
        if term < 0 or term >= len(slots):
            return err("no such term")
        s = slots[term]
        cs = [C.TermCourse(code=e.code, title=ctx.title(e.code), credits=ctx.credits(e.code), status=e.status) for e in ctx.state.student.enrollments if e.term == term]
        card = C.TermCard(term=term, label=s["label"], credits=sum(c.credits for c in cs), cap=s["credit_max"], courses=cs)
        return ToolOut({"card_shown": True}, cards=[C.dump(card)])

    def t_suggest_replies(self, ctx: PlanContext, replies: list[str]) -> ToolOut:
        r = [str(x)[:80] for x in replies if str(x).strip()][:3]
        return ToolOut({"ok": True}, cards=[C.dump(C.RepliesCard(replies=r))] if r else [])
