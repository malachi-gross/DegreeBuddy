"""Degree audit: evaluate a program's requirement tree against a student's record."""
from __future__ import annotations
from collections import Counter
from dataclasses import dataclass, field
from degreebuddy.core.rules import CourseNode, ProgramRequirements, SelectNode, Section, walk
from degreebuddy.engine.additional import Unit, competes, own_course_units
from degreebuddy.engine.applicability import evaluate_applicability
from degreebuddy.engine.catalog import CatalogView
from degreebuddy.engine.evaluate import Ctx, evaluate, enrollment_credits, NON_COUNTING
from degreebuddy.engine.pool import bundles_with, match_filter, match_selector
from degreebuddy.engine.student import StudentRecord
from degreebuddy.engine.types import NodeResult, Status, all_of_status, weakest

MAX_MOVES = 40          # audits tried while settling which pool gets a contested course
_ORDER = {Status.SATISFIED: 3, Status.PARTIAL: 2, Status.UNKNOWN: 1, Status.UNSATISFIED: 0}


@dataclass
class SectionResult:
    name: str
    result: NodeResult
    optional: bool = False
    track: str | None = None
    alternative_of: str | None = None
    credits_stated: tuple[float, float | None] | None = None

    def to_dict(self):
        return {"name": self.name, "optional": self.optional, "track": self.track, "alternative_of": self.alternative_of,
                "credits_stated": self.credits_stated, **self.result.to_dict()}


@dataclass
class AuditResult:
    slug: str
    status: Status
    percent: float
    sections: list[SectionResult] = field(default_factory=list)       # required sections + chosen track sections
    optional_sections: list[SectionResult] = field(default_factory=list)
    alternatives: dict[str, dict] = field(default_factory=dict)       # group -> {"chosen": track, "tracks": {track: percent}}
    constraints: list[dict] = field(default_factory=list)
    credits_counted: float = 0.0
    credits_required: float | None = None
    gpa: float | None = None
    notes: list[str] = field(default_factory=list)
    no_credit: list[dict] = field(default_factory=list)               # over a limit in THIS program and not counted by it: {"code", "credits", "why"}. Use `audit_programs` for the answer across tracked programs
    counted_codes: list[str] = field(default_factory=list)            # every course this program counts toward a requirement

    def to_dict(self):
        return {"slug": self.slug, "status": self.status.value, "percent": round(self.percent, 1),
                "sections": [s.to_dict() for s in self.sections], "optional_sections": [s.to_dict() for s in self.optional_sections],
                "alternatives": self.alternatives, "constraints": self.constraints, "credits_counted": self.credits_counted,
                "credits_required": self.credits_required, "gpa": self.gpa, "notes": self.notes, "no_credit": self.no_credit, "counted_codes": self.counted_codes}


def for_student(cat: CatalogView, audit: dict) -> dict:
    """An audit (`AuditResult.to_dict()`) as a student may see it: it says how far the rules can be trusted and what is unsettled, and when they were read
    with low confidence it makes no claim of completion. The planner and the sweeps keep using the raw numbers."""
    trust = cat.programs[audit["slug"]].trust
    out = {**audit, "trust": trust}
    # "100%" is a promise. Not made while a section needs a person to confirm it, or fewer credits count than the catalog says the program takes.
    out["to_confirm"] = [s["name"] for s in audit["sections"] if s["status"] == Status.UNKNOWN.value]
    need, degree = audit["credits_required"], cat.cfg.degree_credits
    # a stated total as large as the whole degree includes free electives, which the listed requirements do not count
    out["credits_short"] = round(max(0.0, need - audit["credits_counted"]), 1) if need and not (degree and need >= degree) else 0.0
    if out["to_confirm"] or out["credits_short"]:
        out["percent"] = min(audit["percent"], 99.0)
        if audit["status"] == Status.SATISFIED.value:
            out["status"] = Status.UNKNOWN.value
    if trust == "low":
        out["percent"] = None
        out["alternatives"] = {g: {**v, "tracks": {t: {**x, "percent": None} for t, x in v["tracks"].items()}} for g, v in audit["alternatives"].items()}
        if audit["status"] == Status.SATISFIED.value:
            out["status"] = Status.UNKNOWN.value
    return out


def compute_gpa(cat: CatalogView, student: StudentRecord) -> float | None:
    pts, cr = 0.0, 0.0
    for e in student.enrollments:
        if e.status != "completed" or e.grade not in cat.cfg.grade_points or e.source in ("transfer", "ap", "by_exam"):
            continue
        c = enrollment_credits(e, cat)
        pts += cat.cfg.grade_points[e.grade] * c
        cr += c
    return pts / cr if cr else None


def audit_program(cat: CatalogView, student: StudentRecord, slug: str, *, assume_planned: bool = True) -> AuditResult:
    prog = cat.programs.get(slug)
    if prog is None or prog.rules is None:
        return AuditResult(slug, Status.UNKNOWN, 0.0, notes=["no machine-readable requirements for this program yet"])
    rules: ProgramRequirements = prog.rules
    if not assume_planned:
        student = StudentRecord([e for e in student.enrollments if e.status != "planned"], student.profile, student.terms, student.unassigned_credits)
    student.profile.gpa = student.profile.gpa if student.profile.gpa is not None else compute_gpa(cat, student)
    units = own_course_units(rules, cat)
    plain = _run(cat, student, rules)
    if not units:
        return _assemble(cat, student, slug, rules, *plain)
    best = _run_own_courses(cat, student, rules, units, plain)
    audit = _assemble(cat, student, slug, rules, *best)
    # Pools take courses in a fixed order, so one may hold a course only an "additional" requirement could use while it has others to choose from.
    # Keep a move that improves the audit; failing that, one that costs nothing, since it may open the way to the next.
    score = lambda a: (round(a.percent, 6), _ORDER.get(a.status, 0))
    here, here_score, bans, tries = best, score(audit), {}, MAX_MOVES
    while tries > 0:
        level = None
        for move in _moves(units, *here, bans):
            if tries <= 0:
                break
            tries -= 1
            trial_bans = dict(bans)
            for nid, rep in move:
                trial_bans[nid] = trial_bans.get(nid, Counter()) + Counter({rep: 1})
            trial = _run_own_courses(cat, student, rules, units, here, trial_bans)
            other = _assemble(cat, student, slug, rules, *trial)
            if score(other) > here_score:
                level = (trial, score(other), trial_bans)
                break
            if score(other) == here_score and level is None:
                level = (trial, here_score, trial_bans)
        if level is None:
            break
        here, here_score, bans = level
        if here_score > score(audit):
            audit = _assemble(cat, student, slug, rules, *here)
    return audit


def _run(cat: CatalogView, student: StudentRecord, rules: ProgramRequirements, blocked: dict | None = None):
    surplus: dict[str, set[str]] = {}
    # two passes: the second lets overflow pools see what other sections left over
    for _ in range(2):
        ctx = Ctx(cat, student, surplus=surplus, blocked=blocked or {})
        ctx.prefer = [lim for c in rules.constraints for lim in c.limits if (lim.min_courses or lim.min_credits)
                      and (c.when is None or evaluate_applicability(c.when, student, ctx.class_of) is True)]
        results = _run_sections(rules, ctx)
        if ctx.produced_surplus == surplus:
            break
        surplus = ctx.produced_surplus
    return results, ctx


def _run_own_courses(cat, student, rules: ProgramRequirements, units: list[Unit], first, bans: dict[int, Counter] = {}):
    """Evaluate again with every "additional" requirement barred from the courses the others use. Which either/or track is in force can change
    as a result, so repeat until nothing moves. `bans` keeps named courses out of particular pools (see `audit_program`)."""
    results, ctx = first
    for _ in range(4):
        blocked: dict[int, Counter] = dict(bans)
        done: dict[int, Counter] = {}               # courses taken by the additional requirements settled so far: they compete with each other too
        in_force = _in_force(results)
        for u in units:
            shared, own = Counter(), Counter()
            for sec, res in results:
                if competes(u, sec) and (sec is u.section or sec.name in in_force or _same_track(sec, u.section)):
                    shared |= _uses(sec, sec.root, res, ctx, u, units, done, own)
            blocked[id(u.node)] = shared + own + bans.get(id(u.node), Counter())
            trial = Ctx(cat, student, surplus=ctx.surplus, prefer=ctx.prefer, blocked=blocked, owner=u.section.name)
            done[id(u.node)] = _codes(evaluate(u.node, trial), ctx)
        blocked = {k: v for k, v in blocked.items() if v}
        if blocked == ctx.blocked:
            break
        results, ctx = _run(cat, student, rules, blocked)
    return results, ctx


def _codes(res: NodeResult, ctx: Ctx) -> Counter:
    return Counter(ctx.class_of(c) for c in res.codes)


def _uses(sec: Section, node, res: NodeResult, ctx: Ctx, unit: Unit, units: list[Unit], done: dict[int, Counter], own: Counter) -> Counter:
    """Courses the requirements under `node` need, not counting `unit` itself. Of "one of these" only the options needed are used, so a second
    option the student also took stays free. What other additional requirements took is added to `own`."""
    if id(node) in done:
        if competes(unit, sec, node):
            own.update(done[id(node)])
        return Counter()
    if any(node is u.node for u in units) or res.status in (Status.NOT_APPLICABLE, Status.UNSATISFIED) or not competes(unit, sec, node):
        return Counter()
    if not res.children:
        return _codes(res, ctx)
    kids = list(zip(node.children, res.children))
    if node.type != "all_of":
        need = 1 if node.type == "any_of" else node.n
        if res.status == Status.UNKNOWN:                # the choice may be met by something only a person can confirm: a half-finished option claims nothing
            kids = [(c, r) for c, r in kids if r.status != Status.PARTIAL]
        def rank(pair):
            child, r = pair
            wanted = [c for c in _codes(r, ctx) if _could_use(unit, c, ctx)]             # of two equal options, the smaller course is used up here,
            scarce = sum(_fills_minimum(unit.node, c, ctx) for c in wanted)              # and one the unit needs for "at least three at the 200 level" is kept for it
            size = sum(max((enrollment_credits(e, ctx.cat) or 0.0 for e in ctx.student.enrollments if ctx.class_of(e.code) == c), default=0.0) for c in wanted)
            return (id(unit.node) not in {id(x) for x in walk(child)}, r.status != Status.SATISFIED, -(r.earned / r.weight if r.weight else 0.0), len(wanted), scarce, size, len(r.codes))
        kids = sorted(kids, key=rank)[:need]
    out = Counter()
    for child, r in kids:
        out |= _uses(sec, child, r, ctx, unit, units, done, own)
    return out


def _fills_minimum(node, rep: str, ctx: Ctx) -> bool:
    info = ctx.cat.info(rep)
    return info is not None and any((s.min_courses or s.min_credits) and _matches(s, info, ctx.cat) for n in walk(node) if isinstance(n, SelectNode) for s in n.sub)


def _could_use(unit: Unit, rep: str, ctx: Ctx) -> bool:
    info = ctx.cat.info(rep)
    for n in walk(unit.node):
        if isinstance(n, SelectNode) and info is not None and (match_selector(n.pool, info, ctx.cat) or bundles_with(n.pool, rep, ctx.cat)):
            return True
        if isinstance(n, CourseNode) and rep in {ctx.class_of(c) for c in [n.code, *n.aliases, *n.formerly]}:
            return True
    return False


def _moves(units: list[Unit], results, ctx: Ctx, bans: dict[int, Counter]) -> list[list[tuple[int, str]]]:
    """Ways to free courses for an additional requirement that is still short, each a list of (id of a pool, course class to keep out of it).
    One course at a time, where the pool has another of the student's courses to fall back on or does not need this one; then everything the
    requirement could use out of every competing pool at once, for when two pools hold two courses and any single step looks worse."""
    mine = [i for i in (ctx.cat.info(rep) for rep in {ctx.class_of(e.code) for e in ctx.student.enrollments}) if i is not None]
    spare: dict[int, bool] = {}
    def has_spare(nid, n, r):
        if nid not in spare:
            out = {ctx.class_of(c) for c in r.codes} | set(bans.get(nid, ()))
            spare[nid] = any(ctx.class_of(i.code) not in out and match_selector(n.pool, i, ctx.cat) for i in mine) or any(f.bundles for f in n.pool.include)
        return spare[nid]
    credits = {ctx.class_of(e.code): enrollment_credits(e, ctx.cat) or 0.0 for e in ctx.student.enrollments}
    def not_needed(n, r, rep):
        left = [c for c in {ctx.class_of(c) for c in r.codes} if c != rep]
        return len(left) >= (n.min_courses or 0) and sum(credits.get(c, 0.0) for c in left) >= (n.min_credits or 0)
    held: dict[int, tuple] = {}
    def visit(sec, node, res):
        held[id(node)] = (node, res, sec)
        for c, r in zip(getattr(node, "children", None) or [], res.children):
            visit(sec, c, r)
    for sec, res in results:
        visit(sec, sec.root, res)
    out = []
    in_force = _in_force(results)
    for u in units:
        if u.section.name not in in_force:
            continue
        _, res, _ = held.get(id(u.node), (None, None, None))
        if res is None or res.status not in (Status.PARTIAL, Status.UNSATISFIED, Status.UNKNOWN):
            continue
        useful = {rep for rep in ctx.blocked.get(id(u.node), ()) if _could_use(u, rep, ctx)}
        wanted = useful | {ctx.class_of(c) for c in res.codes}
        clear = []
        for nid, (n, r, sec) in held.items():
            if nid not in u.ids and isinstance(n, SelectNode) and competes(u, sec, n):
                taken = {ctx.class_of(c) for c in r.codes} & useful
                spare_here = bool(taken) and has_spare(nid, n, r)
                out += [[(nid, rep)] for rep in sorted(taken) if (spare_here or not_needed(n, r, rep)) and [(nid, rep)] not in out]
                clear += [(nid, rep) for rep in sorted(wanted) if not bans.get(nid, {}).get(rep) and (i := ctx.cat.info(rep)) and match_selector(n.pool, i, ctx.cat)]
        if len(clear) > 1 and clear not in out:
            out.append(clear)
    return out


def _same_track(a: Section, b: Section) -> bool:
    return bool(a.alternative_of) and a.alternative_of == b.alternative_of and (a.track or a.name) == (b.track or b.name)


def _run_sections(rules: ProgramRequirements, ctx: Ctx):
    out: list[tuple[Section, NodeResult]] = []
    for sec in rules.sections:
        ctx.owner = sec.name
        ctx.strict_owner = sec.double_count == "forbidden"
        gate = None
        if sec.exempt_if is not None and evaluate_applicability(sec.exempt_if, ctx.student, ctx.class_of) is True:
            gate = NodeResult("section", Status.NOT_APPLICABLE, sec.name, text=f"Exempt: {sec.exempt_if.text}")
        elif sec.when is not None:
            w = evaluate_applicability(sec.when, ctx.student, ctx.class_of)
            if w is False:
                gate = NodeResult("section", Status.NOT_APPLICABLE, sec.name, text=f"Does not apply: {sec.when.text}")
            elif w is None:
                gate = NodeResult("section", Status.UNKNOWN, sec.name, text=f"Applies only if: {sec.when.text}", notes=["could not tell whether this applies to you"])
        out.append((sec, gate if gate else evaluate(sec.root, ctx)))
    ctx.owner, ctx.strict_owner = None, False
    return out


def _pct(rs: list[NodeResult]) -> float:
    w = sum(r.weight for r in rs)
    return 100.0 * sum(min(r.earned, r.weight) for r in rs) / w if w else 100.0


def _choose_tracks(groups: dict[str, dict[str, list[SectionResult]]]) -> dict[str, tuple[str, dict]]:
    """For each either/or choice, the track the student is closest to finishing, with every track's (status, percent, sections)."""
    out = {}
    for g, tracks in groups.items():
        scored = {}
        for t, srs in tracks.items():
            live = [s.result for s in srs if s.result.status != Status.NOT_APPLICABLE]
            st = all_of_status([s.status for s in live]) if live else Status.NOT_APPLICABLE
            scored[t] = (st, _pct(live), srs)
        usable = {t: v for t, v in scored.items() if v[0] != Status.NOT_APPLICABLE}
        if not usable:
            continue
        # fewest definite failures first (UNKNOWN is not a failure), then most progress
        def rank(t):
            hard = sum(x.result.status in (Status.UNSATISFIED, Status.PARTIAL) for x in usable[t][2])
            return (-hard, usable[t][1])
        best = max(usable, key=rank)
        out[g] = (best, scored)
    return out


def _in_force(results) -> set[str]:
    """Names of the required sections, with only the chosen track of each either/or choice."""
    groups: dict[str, dict[str, list[SectionResult]]] = {}
    names = set()
    for sec, r in results:
        if sec.alternative_of and not sec.optional:
            groups.setdefault(sec.alternative_of, {}).setdefault(sec.track or sec.name, []).append(SectionResult(sec.name, r))
        elif not sec.optional:
            names.add(sec.name)
    return names | {s.name for best, scored in _choose_tracks(groups).values() for s in scored[best][2]}


def _assemble(cat, student, slug, rules: ProgramRequirements, results, ctx: Ctx) -> AuditResult:
    required: list[SectionResult] = []
    optional: list[SectionResult] = []
    groups: dict[str, dict[str, list[SectionResult]]] = {}
    for sec, r in results:
        r.label = r.label or sec.name
        sr = SectionResult(sec.name, r, sec.optional, sec.track, sec.alternative_of,
                           (sec.credits.min, sec.credits.max) if sec.credits else None)
        if sec.optional:
            optional.append(sr)
        elif sec.alternative_of:
            groups.setdefault(sec.alternative_of, {}).setdefault(sec.track or sec.name, []).append(sr)
        else:
            required.append(sr)
    alts: dict[str, dict] = {}
    for g, (best, scored) in _choose_tracks(groups).items():
        required.extend(scored[best][2])
        alts[g] = {"chosen": best, "tracks": {t: {"status": v[0].value, "percent": round(v[1], 1)} for t, v in scored.items()}}
    live = [s.result for s in required if s.result.status != Status.NOT_APPLICABLE]
    status = all_of_status([r.status for r in live]) if live else Status.NOT_APPLICABLE
    percent = _pct(live)
    credits_counted = sum(p.credits for p in ctx.counted.values())
    no_credit = _no_credit(cat, student, ctx, rules.constraints)
    constraints = [_constraint(c, cat, student, ctx, credits_counted, no_credit) for c in rules.constraints]
    if any(c["status"] == "unsatisfied" for c in constraints) and status == Status.SATISFIED:
        status = Status.PARTIAL
    elif any(c["status"] == "unknown" for c in constraints) and status == Status.SATISFIED:
        status = Status.UNKNOWN
    notes = []
    if rules.unparsed:
        notes.append(f"Some requirement text could not be read: {rules.unparsed}")
        if status == Status.SATISFIED:
            status = Status.UNKNOWN
    if rules.confidence == "low":
        notes.append("This program's requirements were parsed with low confidence.")
    tot = rules.total_credits
    if tot and credits_counted < tot.min and status == Status.SATISFIED:
        # the stated total may include free electives the tree does not model, so report it rather than fail the audit
        notes.append(f"Stated total is {tot.min:g} credits; {credits_counted:g} are counted in the listed requirements.")
    if no_credit:
        notes.append("Not counted toward the degree (over a limit): " + ", ".join(f"{n['code']} ({n['why']})" for n in no_credit) + ".")
    return AuditResult(slug, status, percent, required, optional, alts, constraints, credits_counted, tot.min if tot else None,
                       student.profile.gpa, notes, no_credit, sorted(c for p in ctx.counted.values() for c in p.codes))


def _no_credit(cat: CatalogView, student: StudentRecord, ctx: Ctx, constraints=()) -> list[dict]:
    """Courses a requirement's maximum turned away that no other requirement uses: they earn no credit (a fifth first-year
    seminar when only one may count). A course turned away in one requirement but counted in another is fine."""
    out = []
    for e in student.enrollments:
        rep = ctx.class_of(e.code)
        if rep in ctx.capped and rep not in ctx.counted and e.grade not in NON_COUNTING and not any(o["code"] == e.code for o in out):
            out.append({"code": e.code, "credits": enrollment_credits(e, cat), "why": "over the limit in " + ", ".join(sorted(ctx.capped[rep])),
                        "pools": sorted(ctx.capped[rep])})      # the requirements whose maximum turned it away (the planner re-solves with those capped)
    # a maximum that applies to the whole degree ("only one first-year seminar counts"): everything beyond it earns no credit
    seen = {o["code"] for o in out}
    held, reps = [], set()          # one entry per course the student holds, best status first
    for e in sorted(student.enrollments, key=lambda e: (-{"completed": 2, "in_progress": 1}.get(e.status, 0), e.term)):
        info, rep = cat.info(e.code), ctx.class_of(e.code)
        if info is not None and e.grade not in NON_COUNTING and rep not in reps:
            reps.add(rep)
            held.append((rep, enrollment_credits(e, cat), info, e))
    for c in constraints:
        if c.scope != "overall" or not c.limits or (c.when is not None and evaluate_applicability(c.when, student, ctx.class_of) is False):
            continue
        for lim in c.limits:
            if lim.max_courses is None and lim.max_credits is None:
                continue
            matching = [h for h in held if _source_counts(c, h[3]) and _matches(lim, h[2], cat)]
            kept_n, kept_cr = 0, 0.0
            for rep, cr, info, e in matching:
                if (lim.max_courses is None or kept_n + 1 <= lim.max_courses) and (lim.max_credits is None or kept_cr + cr <= lim.max_credits):
                    kept_n, kept_cr = kept_n + 1, kept_cr + cr
                elif e.code not in seen:
                    seen.add(e.code)
                    out.append({"code": e.code, "credits": cr, "why": "over the limit: " + c.text[:80], "pools": []})
    return out


def _matches(limit, info, cat: CatalogView) -> bool:
    return any(match_filter(f, info, cat) for f in limit.where) and not any(match_filter(f, info, cat) for f in limit.exclude)


def _limit_hits(limit, items, cat: CatalogView):
    return [(k, cr, info) for k, cr, info in items if _matches(limit, info, cat)]


def _source_counts(c, e) -> bool:
    """A credit_source limit ("no more than 6 hours of transfer credit") is about where the credit came from, so it only counts those courses."""
    return c.kind != "credit_source" or e.source in (c.sources or ("transfer",))


def _limits_status(c, cat: CatalogView, student: StudentRecord, ctx: Ctx) -> dict:
    """A constraint that carries `limits` ("at most one first-year seminar", "at least two courses above 400") is counted over the
    courses the program uses (scope program) or everything the student holds (scope overall)."""
    if c.scope == "overall":
        held = {}
        for e in student.enrollments:
            info = cat.info(e.code)
            if info is not None and e.grade not in NON_COUNTING and _source_counts(c, e):
                held.setdefault(ctx.class_of(e.code), (ctx.class_of(e.code), enrollment_credits(e, cat), info))
        items = list(held.values())
    else:
        from_source = {ctx.class_of(e.code) for e in student.enrollments if _source_counts(c, e)}
        items = [(k, p.credits, p.infos[0]) for k, p in ctx.counted.items() if p.infos and (c.kind != "credit_source" or k in from_source)]
    bad, detail = False, []
    for lim in c.limits:
        hits = _limit_hits(lim, items, cat)
        n, cr = len(hits), sum(h[1] for h in hits)
        broke = ((lim.max_courses is not None and n > lim.max_courses) or (lim.max_credits is not None and cr > lim.max_credits)
                 or (lim.min_courses is not None and n < lim.min_courses) or (lim.min_credits is not None and cr < lim.min_credits))
        over = (lim.max_courses is not None and n > lim.max_courses) or (lim.max_credits is not None and cr > lim.max_credits)
        bad = bad or broke
        detail.append({"courses": n, "credits": cr, "codes": sorted(h[0] for h in hits), "broke": broke, "over_max": over})
    return {"status": "unsatisfied" if bad else "satisfied", "limits": detail}


def _constraint(c, cat: CatalogView, student: StudentRecord, ctx: Ctx, credits_counted: float, no_credit: list[dict] = ()) -> dict:
    out = {"kind": c.kind, "text": c.text, "status": "unknown"}
    if c.when is not None:
        w = evaluate_applicability(c.when, student, ctx.class_of)
        if w is False:
            out["status"] = "not_applicable"; return out
    if c.limits:
        out.update(_limits_status(c, cat, student, ctx))
    elif c.kind == "min_gpa" and c.value is not None and c.scope in ("program", "overall") and student.profile.gpa is not None:
        out["status"] = "satisfied" if student.profile.gpa >= c.value else "unsatisfied"
        out["actual"] = round(student.profile.gpa, 2)
    elif c.kind == "min_total_credits" and c.value is not None:
        # one enrollment per course, except repeatable ones (ensembles, practica) which count once per term taken
        total = sum(enrollment_credits(e, cat) for e in {(ctx.class_of(e.code), e.term if (cat.info(e.code) and cat.info(e.code).repeatable) else None): e
                                                          for e in student.enrollments if e.grade not in NON_COUNTING}.values())
        total += student.unassigned_credits
        total -= sum(n["credits"] for n in no_credit)      # courses over a limit earn no credit toward the total
        out["status"] = "satisfied" if total >= c.value else "unsatisfied"
        out["actual"] = total
        out["gross"], out["required"] = total + sum(n["credits"] for n in no_credit), c.value
    elif c.kind == "mutually_exclusive" and c.codes:
        held = {ctx.class_of(e.code) for e in student.enrollments}
        n = len([x for x in {ctx.class_of(k) for k in c.codes} if x in held])
        out["status"] = "unsatisfied" if n > 1 else "satisfied"
    elif c.kind == "course_order" and len(c.codes) >= 2:
        terms = {}
        for e in student.enrollments:
            terms.setdefault(ctx.class_of(e.code), e.term)
        seq = [terms.get(ctx.class_of(k)) for k in c.codes]
        if any(t is None for t in seq):
            out["status"] = "satisfied"      # order only matters when both are taken
        else:
            out["status"] = "satisfied" if all(a <= b for a, b in zip(seq, seq[1:])) else "unsatisfied"
    else:
        out["note"] = "not checked automatically"
    return out


def audit_programs(cat: CatalogView, student: StudentRecord, slugs: list[str], *, assume_planned: bool = True) -> tuple[list[AuditResult], list[dict]]:
    """Audit every tracked program and decide which courses earn no credit across ALL of them: a course that is over a limit in one
    program (a second first-year seminar) but counted by another program's requirements still earns credit. Returns the audits, with
    their degree-total constraints corrected for the combined answer, and the combined list of {"code", "credits", "why"}."""
    audits = [audit_program(cat, student, slug, assume_planned=assume_planned) for slug in slugs]
    counted = {cat.rep(c) for a in audits for c in a.counted_codes}
    rules = [cat.programs[a.slug].rules for a in audits if a.slug in cat.programs and cat.programs[a.slug].rules is not None]
    combined, seen = [], set()
    for a in audits:
        for n in a.no_credit:
            rep = cat.rep(n["code"])
            if rep in counted or n["code"] in seen:
                continue
            if n.get("pools") and _has_other_role(cat, student, rules, rep, set(n["pools"])):
                continue                    # wanted elsewhere (named by a requirement, in another pool, or a prerequisite): not wasted
            seen.add(n["code"]); combined.append(n)
    lost = sum(n["credits"] for n in combined)
    for a in audits:
        a.no_credit = combined
        for c in a.constraints:
            if c.get("kind") == "min_total_credits" and "gross" in c:
                c["actual"] = c["gross"] - lost
                c["status"] = "satisfied" if c["actual"] >= c["required"] else "unsatisfied"
    return audits, combined


def _walk(node):
    yield node
    for c in getattr(node, "children", None) or []:
        yield from _walk(c)


def _has_other_role(cat: CatalogView, student: StudentRecord, rules: list[ProgramRequirements], rep: str, pools: set[str]) -> bool:
    """A course turned away by a cap still earns credit if something else wants it: a tracked requirement names it or lists it in another
    pool (a calculus course tagged "first-year launch" that the major needs), or a course in the plan has it as a prerequisite."""
    info = cat.info(rep)
    if info is None:
        return False
    for r in rules:
        for sec in r.sections:
            for n in _walk(sec.root):
                if isinstance(n, CourseNode) and rep in {cat.rep(c) for c in [n.code, *n.aliases, *n.formerly]}:
                    return True
                if isinstance(n, SelectNode) and (n.label or sec.name) not in pools and (match_selector(n.pool, info, cat) or bundles_with(n.pool, rep, cat)):
                    return True
    for e in student.enrollments:
        req = cat.requisites_for(e.code)
        if req is not None and req.root is not None and any(isinstance(n, CourseNode) and rep in {cat.rep(c) for c in [n.code, *n.aliases, *n.formerly]} for n in _walk(req.root)):
            return True
    return False
