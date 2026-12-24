"""Node evaluation, shared by requisite checking (at a term) and program audit (whole record)."""
from __future__ import annotations
from collections import Counter
from dataclasses import dataclass, field
from degreebuddy.core.rules import (CourseNode, SelectNode, ConditionNode, GroupNode, NOfNode, Filter, SubLimit)
from degreebuddy.engine.catalog import CatalogView, CourseInfo
from degreebuddy.engine.applicability import evaluate_applicability
from degreebuddy.core.terms import Calendar
from degreebuddy.engine.distinct import assign
from degreebuddy.engine.pool import confirmation, match_filter, match_selector, filter_is_unmatchable
from degreebuddy.engine.student import StudentRecord, Enrollment
from degreebuddy.engine.types import NodeResult, Status, all_of_status, any_of_status, weakest

NON_COUNTING = {"F", "W", "WF", "NC", "NP", "U", "AU"}
_RANK = {"completed": 2, "in_progress": 1, "planned": 0}


@dataclass
class Pick:
    """One counted unit toward a pool: a course (or a lecture+lab bundle)."""
    key: str
    codes: list[str]
    credits: float
    basis: str
    infos: list[CourseInfo]


@dataclass
class Ctx:
    cat: CatalogView
    student: StudentRecord
    at_term: int | None = None                      # requisite mode: the term the target course is taken in
    claimed: dict[str, str] = field(default_factory=dict)   # class rep -> owner section (exclusive counting)
    owner: str | None = None                        # current section name
    strict_owner: bool = False                      # current section may not reuse courses claimed elsewhere
    surplus: dict[str, set[str]] = field(default_factory=dict)       # section -> class reps that overflow
    produced_surplus: dict[str, set[str]] = field(default_factory=dict)
    counted: dict[str, Pick] = field(default_factory=dict)           # every class counted anywhere (audit credit totals)
    prefer: list = field(default_factory=list)                        # program-wide minimum limits: counting prefers courses that help meet them
    capped: dict[str, set[str]] = field(default_factory=dict)        # class rep -> sections whose maximum refused it (it is over a cap there)
    blocked: dict[int, Counter] = field(default_factory=dict)         # id(node) -> classes other requirements use, for nodes that need courses of their own (engine/additional.py)
    block: Counter = field(default_factory=Counter)                   # the entry of `blocked` in force for the node being evaluated

    def class_of(self, code: str) -> str:
        return self.cat.rep(code)


def enrollment_credits(e: Enrollment, cat: CatalogView) -> float:
    if e.credits is not None:
        return e.credits
    info = cat.info(e.code)
    return info.credits_min if info else cat.cfg.default_course_credits


def _timing_ok(e: Enrollment, timing: str, at_term: int | None) -> bool:
    if at_term is None:
        return True
    if timing == "before":
        return e.term < at_term
    if timing == "concurrent_ok":
        return e.term <= at_term
    return e.term <= at_term  # concurrent_only: a corequisite already completed in an earlier term also satisfies it (as registrars apply it)


def usable_enrollments(ctx: Ctx, timing: str, min_grade: str | None):
    """Yield (enrollment, grade_ok) for enrollments that can count: right timing, not a failing grade, grade minimum not violated.
    grade_ok is None when the grade is not decidable yet (still planned / in progress / pass-fail vs letter minimum)."""
    for e in ctx.student.enrollments:
        if not _timing_ok(e, timing, ctx.at_term):
            continue
        if e.status == "completed" and e.grade in NON_COUNTING:
            continue
        if e.status == "completed" and e.source in ("ap", "by_exam"):
            ok = True          # credit by exam / AP is awarded only at the level the school accepts, so grade minimums are treated as met
        else:
            ok = ctx.cat.cfg.meets_min(e.grade, min_grade) if e.status == "completed" else (None if min_grade else True)
            if ok is None and e.grade is None and e.grade_floor and e.status == "completed":
                ok = True if ctx.cat.cfg.meets_min(e.grade_floor, min_grade) else None     # "at least a C" proves a C minimum, says nothing about a B
        if ok is False:
            continue
        yield e, ok


def _best(es):
    return max(es, key=lambda e: _RANK[e.status])


def build_picks(ctx: Ctx, timing: str, min_grade: str | None, bundles: list[list[str]] = ()) -> tuple[list[Pick], list[str]]:
    by_class: dict[str, list[Enrollment]] = {}
    notes: list[str] = []
    for e, ok in usable_enrollments(ctx, timing, min_grade):
        by_class.setdefault(ctx.class_of(e.code), []).append(e)
    picks = []
    for rep, es in sorted(by_class.items()):
        e = _best(es)
        info = ctx.cat.info(e.code)
        if info is None:
            notes.append(f"{e.code} is not in the catalog")
            continue
        picks.append(Pick(rep, [info.code], enrollment_credits(e, ctx.cat), e.status, [info]))
        if info.repeatable:
            # a course the catalog says may be repeated counts once per distinct term taken (ensembles, practica, lessons)
            rest = sorted({x.term: x for x in es if x is not e and x.term != e.term}.values(), key=lambda x: x.term)
            if info.repeat_limit is not None:
                rest = rest[: info.repeat_limit - 1]
            for k, x in enumerate(rest, 2):
                picks.append(Pick(f"{rep}#{k}", [info.code], enrollment_credits(x, ctx.cat), x.status, [info]))
    return picks, notes


def _bundle_picks(ctx: Ctx, bundles, timing, min_grade) -> list[Pick]:
    """The bundles the student holds in full, as many as possible without using a course twice (one lab cannot complete two lectures)."""
    have = {p.key: p for p in build_picks(ctx, timing, min_grade)[0]}
    out = []
    for b in bundles:
        reps = [ctx.class_of(c) for c in b]
        if all(r in have for r in reps):
            ps = [have[r] for r in reps]
            out.append(Pick("+".join(sorted(reps)), [c for p in ps for c in p.codes], sum(p.credits for p in ps),
                            weakest([p.basis for p in ps]), [i for p in ps for i in p.infos]))
    out.sort(key=lambda p: (-_RANK[p.basis], p.key))

    def best(i: int, used: frozenset) -> list[Pick]:
        if i == len(out):
            return []
        mine = frozenset(ctx.class_of(c) for c in out[i].codes)
        take = [] if mine & used else [out[i], *best(i + 1, used | mine)]
        if len(take) == len(out) - i:
            return take
        skip = best(i + 1, used)
        return skip if len(skip) > len(take) else take
    return best(0, frozenset())


def _unblocked(picks: list[Pick], ctx: Ctx) -> list[Pick]:
    """Leave out what other requirements use. A course taken in several terms loses only as many of them as are used elsewhere."""
    if not ctx.block:
        return picks
    left, out = Counter(ctx.block), []
    for p in picks:
        classes = [ctx.class_of(c) for c in p.codes]
        if any(left[c] > 0 for c in classes):
            left.subtract(classes)
        else:
            out.append(p)
    return out


# ---------------------------------------------------------------- dispatcher
def evaluate(node, ctx: Ctx) -> NodeResult:
    if id(node) in ctx.blocked and ctx.block is not ctx.blocked[id(node)]:
        before, ctx.block = ctx.block, ctx.blocked[id(node)]
        try:
            return evaluate(node, ctx)
        finally:
            ctx.block = before
    gate = _gate(node, ctx)
    if gate is not None:
        return gate
    if isinstance(node, CourseNode):
        res = _course(node, ctx)
    elif isinstance(node, SelectNode):
        res = _select(node, ctx)
    elif isinstance(node, ConditionNode):
        res = _condition(node, ctx)
    elif isinstance(node, (GroupNode, NOfNode)):
        res = _group(node, ctx)
    else:
        raise TypeError(type(node))
    res.label = res.label or node.label
    if node.note:
        res.notes.append(node.note)
    if node.within_terms and ctx.at_term is None and res.status == Status.SATISFIED:
        _late_note(node, res, ctx)
    if node.exempt_if is not None and res.status not in (Status.SATISFIED, Status.NOT_APPLICABLE):
        res.notes.append(f"You may be exempt: {node.exempt_if.text}")
    return res


LATE = "the catalog asks for this by"


def _late_note(node, res: NodeResult, ctx: Ctx) -> None:
    """The requirement is met but later than the catalog asks. It still counts; the student should know."""
    cal = Calendar.from_cohort(ctx.cat.cfg.terms, ctx.student.profile.cohort)
    if cal is None or not res.codes:
        return
    last = cal.slot(cal.regular_horizon(node.within_terms) - 1)
    classes = {ctx.class_of(c) for c in res.codes}
    late = sorted({e.code for e in ctx.student.enrollments if ctx.class_of(e.code) in classes and e.term > last.ordinal}
                  - {e.code for e in ctx.student.enrollments if e.term <= last.ordinal})
    if late:
        res.notes.append(f"{', '.join(late)}: {LATE} {last.label}")


def _gate(node, ctx: Ctx) -> NodeResult | None:
    if node.exempt_if is not None and evaluate_applicability(node.exempt_if, ctx.student, ctx.class_of) is True:
        return NodeResult(node.type, Status.NOT_APPLICABLE, node.label, text=f"Exempt: {node.exempt_if.text}")
    if node.when is not None:
        w = evaluate_applicability(node.when, ctx.student, ctx.class_of)
        if w is False:
            return NodeResult(node.type, Status.NOT_APPLICABLE, node.label, text=f"Does not apply: {node.when.text}")
        if w is None:
            return NodeResult(node.type, Status.UNKNOWN, node.label, text=f"Applies only if: {node.when.text}", notes=["could not tell whether this applies to you"])
    return None


# --------------------------------------------------------------------- course
def _course(n: CourseNode, ctx: Ctx) -> NodeResult:
    classes = {ctx.class_of(c) for c in [n.code, *n.aliases, *n.formerly]}
    cr = ctx.cat.info(n.code)
    weight = cr.credits_min if cr else ctx.cat.cfg.default_course_credits
    res = NodeResult("course", Status.UNSATISFIED, n.label, text=n.code, weight=weight, needs={"codes": [n.code], "min_grade": n.min_grade, "timing": n.timing})
    cands = [(e, ok) for e, ok in usable_enrollments(ctx, n.timing, n.min_grade) if ctx.class_of(e.code) in classes]
    if ctx.block:
        cands = [(e, ok) for e, ok in cands if not ctx.block[ctx.class_of(e.code)]]
    if ctx.strict_owner:
        cands = [(e, ok) for e, ok in cands if ctx.claimed.get(ctx.class_of(e.code), ctx.owner) == ctx.owner]
    if not cands:
        return res
    e, ok = max(cands, key=lambda t: _RANK[t[0].status])
    rep = ctx.class_of(e.code)
    res.codes, res.basis, res.earned = [e.code], e.status, weight
    res.status = Status.SATISFIED if ok is not None or e.status != "completed" else Status.UNKNOWN
    if ok is None and n.min_grade and e.status != "completed":
        res.notes.append(f"needs a grade of {n.min_grade} or better")
    if ok is None and e.status == "completed" and n.min_grade:
        res.status = Status.UNKNOWN
        res.notes.append(f"grade {e.grade} cannot be compared with minimum {n.min_grade}")
    if res.status in (Status.SATISFIED, Status.UNKNOWN):
        _claim(ctx, rep, [e.code], enrollment_credits(e, ctx.cat), e.status, [cr] if cr else [])
    return res


def _claim(ctx: Ctx, rep: str, codes, credits, basis, infos):
    if ctx.owner and ctx.strict_owner:
        ctx.claimed.setdefault(rep, ctx.owner)
    ctx.counted.setdefault(rep, Pick(rep, list(codes), credits, basis, list(infos)))


# --------------------------------------------------------------------- select
def _sub_count(sub: SubLimit, picks: list[Pick], ctx: Ctx):
    def hit(p: Pick):
        if len(p.codes) > 1:                # a bundle also matches a filter that names it as a bundle
            mine = {ctx.class_of(c) for c in p.codes}
            if any(mine == {ctx.class_of(c) for c in b} for f in sub.where for b in f.bundles):
                return True
        return any(any(match_filter(f, i, ctx.cat, ctx.surplus) for f in sub.where) and not any(match_filter(x, i, ctx.cat, ctx.surplus) for x in sub.exclude)
                   for i in p.infos)
    sel = [p for p in picks if hit(p)]
    return len(sel), sum(p.credits for p in sel)


def _select(n: SelectNode, ctx: Ctx) -> NodeResult:
    applies = lambda f: f.when is None or evaluate_applicability(f.when, ctx.student, ctx.class_of) is True
    need_c, need_cr = n.min_courses, n.min_credits
    weight = need_cr if need_cr is not None else (need_c or 1) * ctx.cat.cfg.default_course_credits
    res = NodeResult("select", Status.UNSATISFIED, n.label, text=_pool_text(n), weight=weight,
                     needs={"min_courses": need_c, "min_credits": need_cr, "pool": [f.model_dump(exclude_defaults=True) for f in n.pool.include],
                            "exclude": [f.model_dump(exclude_defaults=True) for f in n.pool.exclude]})
    singles, _ = build_picks(ctx, n.timing, n.min_grade)
    matched = [p for p in singles if match_selector(n.pool, p.infos[0], ctx.cat, applies, ctx.surplus)]
    bundles = [b for f in n.pool.include if f.bundles and applies(f) for b in f.bundles]
    if bundles:
        matched += _bundle_picks(ctx, bundles, n.timing, n.min_grade)
    free = _unblocked(matched, ctx)
    used_elsewhere, matched = [p for p in matched if p not in free], free
    if ctx.strict_owner:
        matched = [p for p in matched if all(ctx.claimed.get(ctx.class_of(c), ctx.owner) == ctx.owner for c in p.codes)]
    # a bundle's members must not also count alone
    bundled = {ctx.class_of(c) for p in matched if len(p.codes) > 1 for c in p.codes}
    matched = [p for p in matched if len(p.codes) > 1 or p.key not in bundled]
    # a match only a person can confirm is used last, and never proves the requirement met
    confirm = {p.key: why for p in matched if len(p.codes) == 1 and (why := confirmation(n.pool, p.infos[0], ctx.cat, applies, ctx.surplus))}
    matched.sort(key=lambda p: (p.key in confirm, -_RANK[p.basis], p.key))      # prefer completed, then in-progress, then planned
    counted, over, capped = _apply_caps(n, matched, ctx)
    for p in capped:
        if p.key in confirm:
            continue
        for c in p.codes:
            ctx.capped.setdefault(ctx.class_of(c), set()).add(n.label or ctx.owner or "a requirement")
    cnt, cr = len(counted), sum(p.credits for p in counted)
    ok_c = need_c is None or cnt >= need_c
    ok_cr = need_cr is None or cr >= need_cr
    sub_fail = []
    for s in n.sub:
        sc, scr = _sub_count(s, counted, ctx)
        if (s.min_courses is not None and sc < s.min_courses) or (s.min_credits is not None and scr < s.min_credits):
            sub_fail.append(s)
    res.codes = [c for p in counted for c in p.codes]
    res.basis = weakest([p.basis for p in counted])
    # a minimum of 0 (an optional pool with only a cap, e.g. "0-9 credits") is trivially met
    prog = min(cr / need_cr, 1.0) if need_cr else (min(cnt / need_c, 1.0) if need_c else 1.0)
    res.earned = prog * weight
    if ok_c and ok_cr and not sub_fail:
        res.status = Status.SATISFIED
    elif counted:
        res.status = Status.PARTIAL
    unsure = [p for p in counted if p.key in confirm]
    if unsure and res.status == Status.SATISFIED and (need_c or need_cr):
        res.status = Status.UNKNOWN
        fits = [p for p in matched if p.key in confirm]
        if len(fits) > len(unsure):
            # any of them may be the one: naming the first by course code would tell the student a history course is their natural science
            res.codes = [c for p in counted if p.key not in confirm for c in p.codes]
            res.needs["confirm"] = []
            for why in dict.fromkeys(confirm[p.key] for p in fits):
                named = [p.codes[0] for p in fits if confirm[p.key] == why]
                named = named[:3] + ["another course"] if len(named) > 3 else named
                res.notes.append(f"confirm that {', '.join(named[:-1])}{' or ' if len(named) > 1 else ''}{named[-1]} counts here: {why}")
        else:
            res.needs["confirm"] = [p.codes[0] for p in unsure]
            res.notes += [f"confirm that {', '.join(p.codes[0] for p in unsure if confirm[p.key] == why)} counts here: {why}" for why in dict.fromkeys(confirm[p.key] for p in unsure)]
    unmatch = any(filter_is_unmatchable(f, ctx.cat) and applies(f) for f in n.pool.include)
    if res.status != Status.SATISFIED:
        res.needs.update({"have_courses": cnt, "have_credits": cr,
                          "short_courses": max(0, (need_c or 0) - cnt), "short_credits": max(0.0, (need_cr or 0) - cr),
                          "unmet_sub_limits": [s.model_dump(exclude_defaults=True) for s in sub_fail]})
        if used_elsewhere:
            res.notes.append("already used by another requirement, so not counted here: " + ", ".join(sorted({c for p in used_elsewhere for c in p.codes})))
        if unmatch:
            res.notes.append("part of this pool is defined by approval or free text and cannot be matched automatically")
            if res.status == Status.UNSATISFIED:
                res.status = Status.UNKNOWN
    for p in counted:
        for c in p.codes:
            _claim(ctx, ctx.class_of(c), [c], enrollment_credits(next(e for e in ctx.student.enrollments if ctx.class_of(e.code) == ctx.class_of(c)), ctx.cat),
                   p.basis, p.infos)
    if ctx.owner and over:
        ctx.produced_surplus.setdefault(ctx.owner, set()).update(p.key for p in over if len(p.codes) == 1)
    return res


def _apply_caps(n: SelectNode, matched: list[Pick], ctx: Ctx):
    """Greedy: take picks in preference order, skipping any that would break a max (total or per sub-limit).
    Stops once the minimums are met so surplus can flow to overflow pools."""
    taken: list[Pick] = []
    over: list[Pick] = []
    capped: list[Pick] = []      # the subset of `over` turned away because a maximum would be broken (not merely surplus)
    def need_more():
        c, cr = len(taken), sum(p.credits for p in taken)
        return (n.min_courses is not None and c < n.min_courses) or (n.min_credits is not None and cr < n.min_credits)
    # first satisfy sub-limit minimums by pulling matching picks forward
    ordered = list(matched)
    for s in n.sub:
        if s.min_courses or s.min_credits:
            hits = [p for p in ordered if _sub_count(s, [p], ctx)[0]]
            ordered = hits + [p for p in ordered if p not in hits]
    for lim in ctx.prefer:                    # a program-wide minimum ("two of the courses at 300+") steers which courses get counted
        hits = [p for p in ordered if any(match_filter(f, p.infos[0], ctx.cat) for f in lim.where) and not any(match_filter(f, p.infos[0], ctx.cat) for f in lim.exclude)]
        ordered = hits + [p for p in ordered if p not in hits]
    for p in ordered:
        c, cr = len(taken) + 1, sum(q.credits for q in taken) + p.credits
        breaks = (n.max_courses is not None and c > n.max_courses) or (n.max_credits is not None and cr > n.max_credits)
        if not breaks:
            for s in n.sub:
                if s.max_courses is None and s.max_credits is None:
                    continue
                sc, scr = _sub_count(s, taken + [p], ctx)
                if (s.max_courses is not None and sc > s.max_courses) or (s.max_credits is not None and scr > s.max_credits):
                    breaks = True
        if breaks:
            over.append(p); capped.append(p); continue
        if not need_more() and not any(_wants(s, taken, ctx) for s in n.sub):
            over.append(p); continue                     # surplus: nothing more is needed here, so it may flow to overflow pools
        taken.append(p)
    return taken, over, capped


def _wants(s: SubLimit, taken, ctx) -> bool:
    sc, scr = _sub_count(s, taken, ctx)
    return (s.min_courses is not None and sc < s.min_courses) or (s.min_credits is not None and scr < s.min_credits)


def _pool_text(n: SelectNode) -> str:
    bits = []
    for f in n.pool.include:
        if f.description:
            bits.append(f.description)
            continue
        parts = []
        if f.subjects: parts.append("/".join(f.subjects))
        if f.level_min is not None: parts.append(f"{f.level_min}+")
        if f.level_max is not None: parts.append(f"≤{f.level_max}")
        if f.attributes: parts.append(" or ".join(f.attributes))
        if f.codes: parts.append(", ".join(f.codes[:6]) + ("…" if len(f.codes) > 6 else ""))
        if f.any_course: parts.append("any course")
        bits.append(" ".join(parts) or "pool")
    amt = f"{n.min_credits:g} credits" if n.min_credits is not None else f"{n.min_courses} course{'s' if n.min_courses != 1 else ''}"
    return f"{amt} from {'; '.join(bits)}"


# ------------------------------------------------------------------ condition
def _condition(n: ConditionNode, ctx: Ctx) -> NodeResult:
    p = ctx.student.profile
    res = NodeResult("condition", Status.UNKNOWN, n.label, text=n.text, needs={"kind": n.kind})
    waived = n.text.lower() in {w.lower() for w in p.waivers} or n.kind in {w.lower() for w in p.waivers}
    if waived:
        res.status = Status.SATISFIED
        res.notes.append("confirmed by you or an advisor")
    elif n.kind == "gpa" and n.value is not None and p.gpa is not None:
        res.status = Status.SATISFIED if p.gpa >= n.value else Status.UNSATISFIED
    elif n.kind == "standing" and p.standing and n.value is None:
        res.status = Status.SATISFIED if p.standing.lower() in n.text.lower() else Status.UNKNOWN
    return res


# ---------------------------------------------------------------------- group
def _frac(r: NodeResult) -> float:
    return (r.earned / r.weight) if r.weight else (1.0 if r.status == Status.SATISFIED else 0.0)


def _distinct(n: GroupNode, ctx: Ctx) -> list[NodeResult]:
    """The children of a `distinct` group, each barred from the courses that answer another child (engine/distinct.py)."""
    cache: dict[tuple, set[str]] = {}
    def usable(timing, min_grade):
        if (timing, min_grade) not in cache:
            cache[timing, min_grade] = {ctx.class_of(e.code) for e, _ in usable_enrollments(ctx, timing, min_grade)}
        return cache[timing, min_grade]
    best: dict[str, int] = {}
    for e in ctx.student.enrollments:
        rep = ctx.class_of(e.code)
        if not ctx.block[rep] and not (ctx.strict_owner and ctx.claimed.get(rep, ctx.owner) != ctx.owner):
            best[rep] = max(best.get(rep, 0), _RANK[e.status])
    out, before = [], ctx.blocked
    try:
        for c, bar in zip(n.children, assign(n.children, sorted(best, key=lambda r: (-best[r], r)), usable, ctx.cat)):
            ctx.blocked = {**before, id(c): bar + ctx.block + before.get(id(c), Counter())}
            out.append(evaluate(c, ctx))
    finally:
        ctx.blocked = before
    return out


def _group(n, ctx: Ctx) -> NodeResult:
    kids = _distinct(n, ctx) if n.type == "all_of" and n.distinct else [evaluate(c, ctx) for c in n.children]
    live = [k for k in kids if k.status != Status.NOT_APPLICABLE]
    res = NodeResult(n.type, Status.NOT_APPLICABLE, n.label, children=kids)
    if not live:
        return res
    sts = [k.status for k in live]
    if isinstance(n, NOfNode):
        sat = sum(s == Status.SATISFIED for s in sts)
        unk = sum(s == Status.UNKNOWN for s in sts)
        need = min(n.n, len(live))
        res.status = Status.SATISFIED if sat >= need else Status.UNKNOWN if sat + unk >= need else \
            Status.PARTIAL if any(s in (Status.SATISFIED, Status.PARTIAL) for s in sts) else Status.UNSATISFIED
        top = sorted(live, key=_frac, reverse=True)[:need]
        res.weight = sum(k.weight for k in top)
        res.earned = sum(k.earned for k in top)
        res.text = f"{need} of {len(live)}"
        res.needs = {"n": need}
    elif n.type == "all_of":
        res.status = all_of_status(sts)
        res.weight, res.earned = sum(k.weight for k in live), sum(k.earned for k in live)
        res.text = "all of"
    else:
        res.status = any_of_status(sts)
        best = max(live, key=lambda k: (k.status == Status.SATISFIED, _frac(k)))
        res.weight, res.earned = best.weight, best.earned
        res.text = "one of"
    res.codes = [c for k in kids for c in k.codes] if res.status != Status.UNSATISFIED else []
    res.basis = weakest([k.basis for k in live if k.status in (Status.SATISFIED, Status.PARTIAL)]) if res.codes else None
    return res
