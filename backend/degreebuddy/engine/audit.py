"""Degree audit: evaluate a program's requirement tree against a student's record."""
from __future__ import annotations
from dataclasses import dataclass, field
from degreebuddy.core.rules import ProgramRequirements, Section
from degreebuddy.engine.applicability import evaluate_applicability
from degreebuddy.engine.catalog import CatalogView
from degreebuddy.engine.evaluate import Ctx, evaluate, enrollment_credits, NON_COUNTING
from degreebuddy.engine.student import StudentRecord
from degreebuddy.engine.types import NodeResult, Status, all_of_status, weakest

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

    def to_dict(self):
        return {"slug": self.slug, "status": self.status.value, "percent": round(self.percent, 1),
                "sections": [s.to_dict() for s in self.sections], "optional_sections": [s.to_dict() for s in self.optional_sections],
                "alternatives": self.alternatives, "constraints": self.constraints, "credits_counted": self.credits_counted,
                "credits_required": self.credits_required, "gpa": self.gpa, "notes": self.notes}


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
    surplus: dict[str, set[str]] = {}
    # two passes: the second lets overflow pools see what other sections left over
    for _ in range(2):
        ctx = Ctx(cat, student, surplus=surplus)
        results = _run_sections(rules, ctx)
        if ctx.produced_surplus == surplus:
            break
        surplus = ctx.produced_surplus
    return _assemble(cat, student, slug, rules, results, ctx)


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
        required.extend(usable[best][2])
        alts[g] = {"chosen": best, "tracks": {t: {"status": v[0].value, "percent": round(v[1], 1)} for t, v in scored.items()}}
    live = [s.result for s in required if s.result.status != Status.NOT_APPLICABLE]
    status = all_of_status([r.status for r in live]) if live else Status.NOT_APPLICABLE
    percent = _pct(live)
    credits_counted = sum(p.credits for p in ctx.counted.values())
    constraints = [_constraint(c, cat, student, ctx, credits_counted) for c in rules.constraints]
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
    return AuditResult(slug, status, percent, required, optional, alts, constraints, credits_counted, tot.min if tot else None,
                       student.profile.gpa, notes)


def _constraint(c, cat: CatalogView, student: StudentRecord, ctx: Ctx, credits_counted: float) -> dict:
    out = {"kind": c.kind, "text": c.text, "status": "unknown"}
    if c.when is not None:
        w = evaluate_applicability(c.when, student, ctx.class_of)
        if w is False:
            out["status"] = "not_applicable"; return out
    if c.kind == "min_gpa" and c.value is not None and c.scope in ("program", "overall") and student.profile.gpa is not None:
        out["status"] = "satisfied" if student.profile.gpa >= c.value else "unsatisfied"
        out["actual"] = round(student.profile.gpa, 2)
    elif c.kind == "min_total_credits" and c.value is not None:
        # one enrollment per course, except repeatable ones (ensembles, practica) which count once per term taken
        total = sum(enrollment_credits(e, cat) for e in {(ctx.class_of(e.code), e.term if (cat.info(e.code) and cat.info(e.code).repeatable) else None): e
                                                          for e in student.enrollments if e.grade not in NON_COUNTING}.values())
        total += student.unassigned_credits
        out["status"] = "satisfied" if total >= c.value else "unsatisfied"
        out["actual"] = total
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
