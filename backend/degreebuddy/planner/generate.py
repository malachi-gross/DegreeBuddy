"""Compile requirement trees + requisites into a CP-SAT model, solve, then verify with the rules engine."""
from __future__ import annotations
import copy
import dataclasses
import re
from dataclasses import dataclass, field
from ortools.sat.python import cp_model
from degreebuddy.core.rules import Requisites, CourseNode, SelectNode, ConditionNode, GroupNode, NOfNode, ProgramRequirements, walk
from degreebuddy.core.terms import Calendar
from degreebuddy.engine import CatalogView, Enrollment, StudentRecord, StudentProfile, Status, audit_program, audit_programs, validate_plan
from degreebuddy.engine.applicability import evaluate_applicability
from degreebuddy.engine.evaluate import enrollment_credits
from degreebuddy.engine.additional import competes, own_course_units
from degreebuddy.engine.pool import match_selector, filter_is_unmatchable
from degreebuddy.engine.restrictions import WHY
from degreebuddy.planner.options import PlanOptions

POLISH_S = 6.0                                                  # how long to improve a plan that already works
SCALE = 10                                                       # credits are solved as integers (tenths)
UNPLANNABLE_TITLE = re.compile(r"independent study|special topics|honors thesis|honors research|internship|directed reading|undergraduate research|readings in|practicum|field work|study abroad|exchange", re.I)


@dataclass
class PlannedItem:
    code: str | None                  # None for a free-elective placeholder
    title: str
    credits: float
    term: int
    kind: str                         # course | free_elective
    flags: list[str] = field(default_factory=list)

    def to_dict(self):
        return {"code": self.code, "title": self.title, "credits": self.credits, "term": self.term, "kind": self.kind, "flags": self.flags}


@dataclass
class PlanResult:
    status: str                       # ok | verified_with_gaps | failed_verification | infeasible | error
    items: list[PlannedItem] = field(default_factory=list)
    terms_used: int = 0
    audits: list[dict] = field(default_factory=list)
    issues: list[dict] = field(default_factory=list)
    assumptions: list[str] = field(default_factory=list)
    skipped: list[dict] = field(default_factory=list)   # requirements left out because no course can be scheduled for them
    offering_notes: list[dict] = field(default_factory=list)   # planned courses whose history says they may not run when planned: {code, term, label, text}
    no_credit: list[dict] = field(default_factory=list) # courses in the plan that no tracked program counts and that are over a limit
    message: str = ""
    first_term: int = 0         # earlier terms are over: whatever the student has there was left alone
    complete: bool = False      # every requirement the audit can check is covered and nothing was left out
    blank_credits: float = 0.0  # credits of free-elective placeholders: the student still has to choose these
    conflicts: list[dict] = field(default_factory=list)   # courses the student placed that stop this plan: {code, term, text}
    stats: dict = field(default_factory=dict)

    def to_dict(self):
        return {"status": self.status, "message": self.message, "items": [i.to_dict() for i in self.items], "terms_used": self.terms_used,
                "audits": self.audits, "issues": self.issues, "assumptions": self.assumptions, "skipped": self.skipped, "no_credit": self.no_credit, "offering_notes": self.offering_notes, "first_term": self.first_term, "complete": self.complete, "blank_credits": self.blank_credits, "conflicts": self.conflicts, "stats": self.stats}


def difficulty(credits: float, level: int | None) -> int:
    """A course's weight for balancing terms: credits, scaled up for upper-level work (100-level 2x, 200 3x, 300 4x, 400 5x)."""
    return int(round(credits)) * (2 + max(0, ((level or 100) - 100) // 100))


def _iround(x: float) -> int:
    return int(round(x * SCALE))


# A requisite that is nothing but one of these needs a person's decision, so the planner cannot put the course in a term.
# Standing, GPA, major and residency conditions are different: the student can simply meet them, so such courses stay plannable.
GATE_KINDS = frozenset({"permission", "approval", "program_admission", "test_score", "proficiency", "activity", "experience", "other"})


def _blocked(node, cat) -> bool | None:
    """True if nothing the planner can schedule satisfies `node`; None if the planner drops it (a course missing from the catalog)."""
    if isinstance(node, ConditionNode):
        return node.kind in GATE_KINDS
    if isinstance(node, CourseNode):
        return None if cat is not None and cat.info(node.code) is None else False
    if isinstance(node, (GroupNode, NOfNode)):
        kids = [b for b in (_blocked(c, cat) for c in node.children) if b is not None]
        if not kids:
            return None
        if isinstance(node, NOfNode):
            return sum(not b for b in kids) < min(node.n, len(kids))
        if node.type == "any_of":
            return all(kids)
        return any(kids)
    return False


def _person_gated(r, cat=None) -> bool:
    """A requisite no schedulable course combination can meet: permission/placement only, or every alternative is (the rest are not in the catalog)."""
    if r is None or r.root is None or _placement_only(r.root):
        return False
    return _blocked(r.root, cat) is True


def _placement_only(root) -> bool:
    """The one thing asked for is the school's own placement ("Placement via English Department guidelines"). Every new student goes through it,
    so the course is planned and the placement is listed as something to confirm. Advanced placement (AP) credit is not that: most students have none."""
    text = (root.text or "").lower() if isinstance(root, ConditionNode) and root.kind == "test_score" else ""
    return "placement" in text and "advanced placement" not in text


def _select_name(node: SelectNode, owner: str | None) -> str:
    """What to call a selection when reporting it: its own label, else the section it belongs to."""
    return node.label or (owner or "").split(":", 1)[-1] or "A required selection"


def _slice_name(node: SelectNode, sub, owner: str | None) -> str:
    """What to call one part of a selection ("at least 1 credit from HES 100-199")."""
    bits = []
    for f in sub.where:
        lo, hi = f.level_min, f.level_max
        level = f"{lo}-{hi}" if lo is not None and hi is not None else f"{lo} or above" if lo is not None else f"{hi} or below" if hi is not None else ""
        what = "/".join(f.subjects) or ", ".join(f.codes[:4]) or ", ".join(a.partition(":")[2] for a in f.attributes) or f.description or ""
        bits.append(" ".join(x for x in (what, level) if x) or "part of the list")
    k, unit = (sub.min_courses, "course") if sub.min_courses is not None else (sub.min_credits, "credit")
    return f"{_select_name(node, owner)}: at least {k:g} {unit}{'' if k == 1 else 's'} from {' or '.join(bits)}"


class _Model:
    def __init__(self, cat: CatalogView, student: StudentRecord, programs: list[str], opt: PlanOptions, drop: frozenset[str] = frozenset(), relax: bool = False, forbid: frozenset[str] = frozenset(), hard_caps: frozenset[str] = frozenset()):
        self.cat, self.student, self.opt = cat, student, opt
        self.hard_caps = hard_caps                 # labels of capped requirements an earlier attempt overfilled: cap EVERY member, not just the exclusive ones
        self.forbid = forbid                       # courses an earlier attempt scheduled that earned no credit: never schedule them again
        self.drop = drop                           # requirements left out because together they made the plan infeasible
        self.relax = relax                         # diagnose: make each requirement optional so the solver can keep as many as possible
        self.soft: list[tuple[str, object]] = []   # (requirement key, literal that is true when the plan meets it)
        self.seed = 1
        self.late: list = []                       # 1 for each first-year requirement the plan leaves until later
        self.own_keys: set[str] = set()            # requirements that need courses of their own (engine/additional.py)
        self.m = cp_model.CpModel()
        self.true = self.m.NewConstant(1)
        self.assumptions: set[str] = set()
        self.skipped: dict[str, str] = {}          # course code -> why it cannot be scheduled
        self.flags: dict[str, list[str]] = {}
        cal = Calendar.from_cohort(cat.cfg.terms, student.profile.cohort)
        if cal is None:
            raise ValueError("a valid entry term (cohort like '2026-fall') is required")
        self.slots = cal.slots(cal.regular_horizon(opt.regular_terms))
        if opt.today is not None and not any(sl.open_on(opt.today) and not sl.spec.optional for sl in self.slots):
            # everything the student asked for is in the past (a fifth year): plan the next year rather than nothing
            n = opt.regular_terms
            while sum(sl.open_on(opt.today) and not sl.spec.optional for sl in self.slots) < 2 and n < 40:
                n += 1
                self.slots = cal.slots(cal.regular_horizon(n))
            self.assumptions.add(f"The terms you asked for are over, so this plan continues through {self.slots[-1].label}.")
        self.T = len(self.slots)
        open_from = next((sl.ordinal for sl in self.slots if sl.open_on(opt.today)), self.T) if opt.today is not None else 0
        # ---- fixed record
        self.move = {cat.rep(c) for c in opt.move}
        fixed = [e for e in student.enrollments if e.status != "planned" or e.term < open_from or (opt.lock_planned and cat.rep(e.code) not in self.move)]     # a course placed in a term that is over was taken, not planned
        self.fixed_enr = fixed
        done_terms = [e.term for e in student.enrollments if e.status in ("completed", "in_progress") and e.term >= 0]
        self.first_free = max((max(done_terms) + 1) if done_terms else 0, open_from)
        held = {e.term for e in fixed}
        self.empty_past = [sl.label for sl in self.slots[: open_from] if not sl.spec.optional and sl.ordinal not in held]
        if self.empty_past:
            self.assumptions.add(f"{' and '.join(self.empty_past)} {'is' if len(self.empty_past) == 1 else 'are'} over, so nothing was added there. Import your transcript or add what you took, then plan again.")
        self.fixed_term: dict[str, int] = {}
        for e in fixed:
            self.fixed_term.setdefault(cat.rep(e.code), e.term)
        self.programs = programs
        self.opts_selects: list[tuple[SelectNode, str]] = []

    # ------------------------------------------------------------ universe
    def build_universe(self):
        cat = self.cat
        trees = []
        self.rules: dict[str, ProgramRequirements] = {}
        for slug in self.programs:
            p = cat.programs.get(slug)
            if p and p.rules:
                self.rules[slug] = p.rules
        applies = lambda a: evaluate_applicability(a, self.student, cat.rep) is not False
        self._applies = applies
        score: dict[str, int] = {}
        pools: list[tuple[SelectNode, list[str]]] = []
        seeds: set[str] = set()
        for slug, rules in self.rules.items():
            for sec in rules.sections:
                if sec.optional or (sec.when and not applies(sec.when)):
                    continue
                for n in walk(sec.root):
                    if isinstance(n, CourseNode):
                        seeds.update(cat.rep(c) for c in [n.code, *n.aliases, *n.formerly])
                    elif isinstance(n, SelectNode):
                        mem = self._members(n)
                        pools.append((n, mem))
                        for c in mem:
                            score[c] = score.get(c, 0) + 1
        self.named_subjects = {c.split()[0] for c in seeds}      # subjects the tracked programs name courses in
        self.score, self.seeds = score, seeds    # how many requirement pools list a course, and the courses requirements name outright
        cand: set[str] = set(seeds)
        explicit: set[str] = set(seeds)       # named by code in a requirement or requisite: schedulable even if the title looks like a practicum
        for n, mem in pools:
            for b in self._bundles(n):            # a lecture + lab only helps whole, so its parts are never cut by the ranking below
                cand.update(b)
            ranked = sorted(mem, key=lambda c: (-score[c], cat.info(c).level or 0, c))
            cand.update(ranked[: self.opt.max_candidates_per_pool])
            # a sub-limit minimum ("at least one 500-level") needs candidates from that slice too, or the lowest-level ones crowd it out
            for sl in n.sub:
                capped = sl.max_courses is not None or sl.max_credits is not None
                if not (sl.min_courses or sl.min_credits or capped):
                    continue
                from degreebuddy.engine.pool import match_filter
                hit = lambda c: any(match_filter(f, cat.info(c), cat) for f in sl.where) and not any(match_filter(f, cat.info(c), cat) for f in sl.exclude)
                key = lambda c: (-score[c], cat.info(c).level or 0, c)
                if sl.min_courses or sl.min_credits:
                    cand.update(sorted([c for c in mem if hit(c)], key=key)[: self.opt.max_candidates_per_pool])
                if capped:                    # "at most N below 200" is only satisfiable with candidates from outside the capped slice
                    cand.update(sorted([c for c in mem if not hit(c)], key=key)[: self.opt.max_candidates_per_pool])
        # prerequisite closure: courses a candidate needs, so the solver may schedule them
        frontier = set(cand) | self.move
        for _ in range(8):                      # language sequences run 5+ deep (300 <- 204 <- 203 <- 102 <- 101)
            nxt: set[str] = set()
            for c in frontier:
                r = cat.requisites_for(c)
                if r is None or r.root is None:
                    continue
                for n in walk(r.root):
                    if isinstance(n, CourseNode):
                        named = {cat.rep(x) for x in [n.code, *n.aliases, *n.formerly]}
                        nxt.update(named); explicit.update(named)
                    elif isinstance(n, SelectNode) and len(cand) <= 500:      # past that, only the courses prerequisites name: a chain cut short makes a requirement look impossible
                        mem = self._members(n)
                        nxt.update(sorted(mem, key=lambda x: (cat.info(x).level or 0, x))[:12])
            frontier = nxt - cand
            cand |= nxt
            if not frontier:
                break
        cand = {c for c in cand if cat.info(c) is not None} | {c for c in self.move if cat.info(c) is not None}
        explicit |= self.move
        self.fixed_reps = set(self.fixed_term)
        self.student_reps = {cat.rep(e.code) for e in self.student.enrollments}     # courses the student put in their own plan: never second-guessed by history
        self.cands = sorted(c for c in cand if c not in self.fixed_reps and c not in self.forbid and not self._no_record(c) and self._plannable(c, c in explicit))
        self.universe = set(self.cands) | self.fixed_reps

    def _members(self, n: SelectNode) -> list[str]:
        cat = self.cat
        out, seen = [], set()
        ap = lambda f: f.when is None or evaluate_applicability(f.when, self.student, cat.rep) is not False
        for info in cat.courses.values():
            r = cat.rep(info.code)
            if r in seen or (r not in cat.courses and cat.info(r) is None):
                continue
            if self._counts(n, info, ap):
                seen.add(r); out.append(r)
        return out

    def _counts(self, n: SelectNode, info, ap) -> bool:
        """Is this course in the pool, for planning? One that matches only by a tag that belongs to special sections of it ("first-year launch")
        is not: the plan cannot promise the student gets such a section."""
        cat, special = self.cat, self.cat.cfg.section_only_attributes
        if not match_selector(n.pool, info, cat, ap):
            return False
        if not special or not any(a in special for f in n.pool.include for a in f.attributes):
            return True
        plain = [f.model_copy(update={"attributes": [a for a in f.attributes if a not in special]}) if f.attributes else f
                 for f in n.pool.include if not f.attributes or any(a not in special for a in f.attributes)]
        return bool(plain) and match_selector(n.pool.model_copy(update={"include": plain}), info, cat, ap)

    def _bundles(self, n: SelectNode) -> list[list[str]]:
        """The pool's lecture + lab bundles whose courses are all in this catalog edition, as course classes."""
        cat, out = self.cat, []
        for f in n.pool.include:
            if f.when is None or evaluate_applicability(f.when, self.student, cat.rep) is not False:
                for b in f.bundles:
                    reps = sorted({cat.rep(c) for c in b})
                    if all(cat.info(c) for c in reps) and reps not in out:
                        out.append(reps)
        return out

    # ------------------------------------------------------------ offering history
    def _pattern(self, c: str):
        return self.cat.offering_for(c) if self.opt.use_offerings and self.cat.offerings else None

    def _no_record(self, c: str) -> bool:
        """History says it did not run in any recent term we checked, no coming schedule lists it, and the student did not put it in their own plan."""
        p = self._pattern(c)
        return bool(p and p.label == "no-recent-record" and not self.cat.announced_for(c) and c not in self.student_reps)

    def _slot_blocked(self, c: str, sl) -> bool:
        """True if this course should not be placed in this term: its school's published schedule for the term leaves it out, or it runs
        only in the other season. A published schedule beats history."""
        if sl.key in self.cat.announced_for(c):
            return False
        if sl.key in self.cat.announced_terms:
            return True
        p = self._pattern(c)
        return bool(p and p.label in ("fall", "spring") and sl.spec.name != p.label)

    def _unschedulable(self, classes: set[str]) -> str | None:
        """Why no course in this class can ever be scheduled by the planner, or None. A completed course is never unschedulable."""
        if any(c in self.fixed_reps for c in classes):
            return None
        reasons = set()
        for c in classes:
            if self.cat.info(c) is None:
                reasons.add("is not in this catalog edition")
                continue
            r = self.cat.requisites_for(c)
            if _person_gated(r, self.cat):
                reasons.add("can only be entered with permission or placement")
                continue
            if (r0 := self.cat.info(c).restriction) and r0[0] == "exam" and c not in self.student_reps:
                reasons.add(WHY["exam"])
                continue
            if self._no_record(c):
                reasons.add("had no sections in the recent terms we checked; add it yourself if your school lists it")
                continue
            return None
        return sorted(reasons)[0] if reasons else None

    def _plannable(self, c: str, explicit: bool = False) -> bool:
        """Filler picks skip practicums, internships and independent study; a course a requirement names by code is always allowed."""
        info = self.cat.info(c)
        if info is None or (not explicit and UNPLANNABLE_TITLE.search(info.title or "")):
            return False
        if info.restriction and c not in self.student_reps:
            kind, text = info.restriction
            # a course kept for majors is fine in the student's own subjects; otherwise only a requirement that names the course may schedule it
            own = kind == "group" and c.split()[0] in self.named_subjects and re.search(r"\bmajors?\b|\bminors?\b", text, re.I)
            if kind == "exam" or not (explicit or own):
                return False
            self.flags.setdefault(c, []).append(f"The catalog says this course {WHY[kind]}: {text}.")
        r = self.cat.requisites_for(c)
        if _person_gated(r, self.cat):
            return False                          # permission-only courses cannot be scheduled
        return True

    # ------------------------------------------------------------ variables
    def build_vars(self):
        m, cat = self.m, self.cat
        self.x: dict[tuple[str, int], cp_model.IntVar] = {}
        for c in self.cands:
            for t, sl in enumerate(self.slots):
                if t < self.first_free or (sl.spec.optional and self.opt.summers == "no") or self._slot_blocked(c, sl):
                    continue
                self.x[c, t] = m.NewBoolVar(f"x_{c}_{t}")
            vs = [self.x[c, t] for t in range(self.T) if (c, t) in self.x]
            if vs and c in self.move:
                m.Add(sum(vs) == 1)            # the student chose this course: it may move, it may not disappear
            elif vs and not cat.info(c).repeatable:
                m.AddAtMostOne(vs)             # repeatable courses (ensembles, practica) may be taken in several terms
            elif vs and cat.info(c).repeat_limit is not None:
                m.Add(sum(vs) <= cat.info(c).repeat_limit)
        self.cr = {c: _iround(cat.info(c).credits_min) for c in self.cands}
        self.fixed_cr = {}
        for e in self.fixed_enr:
            self.fixed_cr[e.term] = self.fixed_cr.get(e.term, 0) + _iround(enrollment_credits(e, cat))
        self.unplaced_fixed_total = sum(self.fixed_cr.values())

    def _const(self, v: int):
        return self.m.NewConstant(v)

    def have(self, c: str, rel: tuple[str, int] | None):
        """Linear expression: 1 if the student has course class `c` (optionally relative to a term), else 0, including candidates."""
        terms = []
        const = 0
        ft = self.fixed_term.get(c)
        if ft is not None:
            if rel is None or self._rel_ok(ft, rel):
                const = 1
        for t in range(self.T):
            if (c, t) in self.x and (rel is None or self._rel_ok(t, rel)):
                terms.append(self.x[c, t])
        return sum(terms) + const if terms else const

    @staticmethod
    def _rel_ok(tc: int, rel: tuple[str, int]) -> bool:
        timing, t = rel
        return tc < t if timing == "before" else tc <= t

    def at_most(self, expr, k: int):
        """expr <= k, always (expr may be a plain int: a record already over the limit is not something the planner can undo)."""
        if not isinstance(expr, int):
            self.m.Add(expr <= k)

    def ge(self, lit, expr, k: int):
        """lit => expr >= k (expr may be a plain int)."""
        if isinstance(expr, int):
            if expr < k:
                self.m.Add(lit == 0)
            return
        self.m.Add(expr >= k).OnlyEnforceIf(lit)

    # ------------------------------------------------------------ compile trees
    def compile(self, node, lit, ctx: dict):
        """Add constraints so that `lit` => node satisfied. ctx: {"term": t or None, "owner": section or None, "strict": bool, "mode": "req"|"prereq"}.
        Returns False if the node does not apply to this student (it then imposes nothing and is dropped by its parent)."""
        cat = self.cat
        if node.exempt_if is not None and evaluate_applicability(node.exempt_if, self.student, cat.rep) is True:
            return False
        if node.when is not None and evaluate_applicability(node.when, self.student, cat.rep) is False:
            return False
        if node.within_terms and ctx.get("mode") == "req":
            self._in_window(node, lit, ctx)
        rel = lambda timing: (("concurrent_ok" if ctx.get("mode") == "window" else timing), ctx["term"]) if ctx["term"] is not None else None
        if isinstance(node, CourseNode):
            classes = {cat.rep(c) for c in [node.code, *node.aliases, *node.formerly]}
            why = self._unschedulable(classes)
            if why:
                # nothing can be scheduled for this (not in the catalog, or permission/placement only): leave it out of the model and say so
                self.skipped.setdefault(node.code, why)
                return False
            if node.min_grade:
                self.assumptions.add("Minimum grades in requisites and requirements are assumed to be met.")
            if ctx["strict"] or ctx.get("distinct") is not None or self._contested(node, ctx, classes):
                use = self._use_vars(node, [c for c in classes if c in self.universe], ctx, rel(node.timing))
                self.ge(lit, sum(use.values(), 0), 1)
            else:
                expr = sum((self.have(c, rel(node.timing)) for c in classes), 0)
                self.ge(lit, expr, 1)
            return True
        if isinstance(node, SelectNode):
            ap = lambda f: f.when is None or evaluate_applicability(f.when, self.student, cat.rep) is not False
            members = [c for c in self.universe if c != ctx.get("self") and cat.info(c) and self._counts(node, cat.info(c), ap)]
            live_filters = [f for f in node.pool.include if ap(f)]
            if any(filter_is_unmatchable(f, cat) for f in live_filters):
                self.assumptions.add("Part of some requirements (approved lists, free text, or categories this catalog does not label) cannot be matched automatically; check them with your advisor.")
                if all(filter_is_unmatchable(f, cat) for f in live_filters):
                    return True                      # nothing to plan against; the audit reports it as "needs a look"
            bundles = [b for b in self._bundles(node) if all(c in self.universe and c != ctx.get("self") for c in b)]
            if not members and not bundles and (node.min_courses or node.min_credits):
                # no course the planner could schedule matches (stale codes on the program page, or only permission-only courses): leave it out and say so
                self.skipped.setdefault(_select_name(node, ctx.get("owner")), "none of its courses are in this catalog edition or can be scheduled")
                return False
            if members and not bundles and not any(cat.info(c).repeatable for c in members) and not any(f.any_course or f.by_approval for f in live_filters) and (
                    (node.min_courses or 0) > len(members) or (node.min_credits or 0) > sum(cat.info(c).credits_min or 0 for c in members)):
                # the catalog holds too few of the listed courses to ever reach the required count or credits (stale codes on the program page)
                self.skipped.setdefault(_select_name(node, ctx.get("owner")), "too few of its courses are in this catalog edition or can be scheduled to meet it")
                return False
            rl = rel(node.timing)
            if ctx.get("mode") == "req" and (node.max_courses is not None or node.max_credits is not None):
                # A maximum ("only one first-year seminar") means courses beyond it earn nothing, so never schedule them. Courses that
                # another requirement also lists stay free: they may be needed there. Only courses that exist to fill this pool are capped.
                key = node.label or (ctx.get("owner") or "").split(":", 1)[-1]
                only = [c for c in members if ("*" in self.hard_caps or key in self.hard_caps or self.score.get(c, 0) <= 1) and c not in self.seeds]
                if node.max_courses is not None:
                    self.at_most(sum((self.have(c, None) for c in only), 0), node.max_courses)
                if node.max_credits is not None:
                    self.at_most(sum((self.cr_of(c) * self.have(c, None) for c in only), 0), _iround(node.max_credits))
            from degreebuddy.engine.pool import match_filter
            use = self._use_vars(node, members, ctx, rl)
            packs = self._bundle_vars(node, bundles, use, ctx, rl)       # {name: (variable, credits)}: each counts as one pick
            def sub_members(s):
                named = [{cat.rep(c) for c in b} for f in s.where for b in f.bundles]
                hit = lambda c: any(match_filter(f, cat.info(c), cat) for f in s.where) and not any(match_filter(f, cat.info(c), cat) for f in s.exclude)
                return [k for k in packs if set(k.split("+")) in named or any(hit(c) for c in k.split("+"))] + [c for c in members if hit(c)]
            # The engine does not credit a course that would break a sub-limit maximum, so those caps must shape the count here too.
            caps = [(sub_members(s), s.max_courses, False) for s in node.sub if s.max_courses is not None] + \
                   [(sub_members(s), _iround(s.max_credits), True) for s in node.sub if s.max_credits is not None]
            if node.min_courses is not None:
                self._count(lit, [*members, *packs], node.min_courses, use, packs, False, caps)
            if node.min_credits is not None:
                self._count(lit, [*members, *packs], _iround(node.min_credits), use, packs, True, caps)
            for s in node.sub:
                if s.min_courses is None and s.min_credits is None:
                    continue
                sm = sub_members(s)
                if ctx.get("must") and not any(cat.info(c).repeatable for c in sm if c not in packs) and (
                        len(sm) < (s.min_courses or 0) or sum(packs[c][1] if c in packs else cat.info(c).credits_min or 0 for c in sm) < (s.min_credits or 0)):
                    # the catalog cannot fill this part of the selection (a renamed subject, stale codes): plan the rest and say so.
                    # Inside a choice ("one of") the option stays impossible instead, so another option is picked.
                    self.skipped.setdefault(_slice_name(node, s, ctx.get("owner")), "too few courses in this catalog edition match this part; the rest of the requirement is planned")
                    continue
                if s.min_courses is not None:
                    self._count(lit, sm, s.min_courses, use, packs, False)
                if s.min_credits is not None:
                    self._count(lit, sm, _iround(s.min_credits), use, packs, True)
            return True
        if isinstance(node, ConditionNode):
            self.assumptions.add("Conditions that only a person can confirm (permission, admission, test scores) are assumed to be met: " + node.text[:80])
            return True
        if isinstance(node, (GroupNode, NOfNode)):
            if node.type == "all_of":
                live = False
                seats: list[dict] | None = [{} for _ in node.children] if node.distinct and ctx.get("mode") == "req" else None
                for i, ch in enumerate(node.children):
                    live = self.compile(ch, lit, {**ctx, "distinct": seats[i]} if seats is not None else ctx) or live
                if seats is not None:
                    self._one_seat_each(seats)
                return live
            opts, live_children = [], 0
            cond_only = 0
            meetable = 0                                   # conditions the student can simply satisfy (major, standing, GPA...)
            ctx = {**ctx, "must": False}
            for ch in node.children:
                if isinstance(ch, ConditionNode):
                    cond_only += 1
                    meetable += ch.kind not in GATE_KINDS
                    continue
                b = self.m.NewBoolVar("b")
                if self.compile(ch, b, ctx if ctx.get("choice") is not None else {**ctx, "choice": id(node)}):
                    opts.append(b)
                    live_children += 1
            if not opts:
                if cond_only:
                    if meetable and node.type == "any_of":
                        self.assumptions.add("Conditions such as major or standing are assumed to be met.")
                    elif ctx["mode"] == "prereq":
                        self.m.Add(lit == 0)          # only a permission-type route: do not schedule
                    else:
                        self.assumptions.add("A requirement can only be met by a condition a person must confirm.")
                    return True
                return False
            need = 1 if node.type == "any_of" else min(node.n, len(opts) + cond_only)
            self.m.Add(sum(opts) >= min(need, len(opts))).OnlyEnforceIf(lit)
            return True
        raise TypeError(type(node))

    def _use_vars(self, node, members, ctx, rel) -> dict:
        """What each course contributes to this requirement: simply having it, or, where a course may count only once, a variable that says it is used here."""
        if ctx["strict"]:
            use = self._claim_vars(members, ctx, rel)
        else:
            use = {c: self.have(c, rel) for c in members}
        contested = self._contested(node, ctx, members)
        for c in contested:
            if not ctx["strict"]:
                have, use[c] = use[c], (self.m.NewIntVar(0, self.T, f"n_{c}") if self.cat.info(c).repeatable else self.m.NewBoolVar(f"n_{c}"))
                self.m.Add(use[c] <= have)
        if ctx.get("distinct") is not None:
            for c in list(use):
                have, use[c] = use[c], (self.m.NewIntVar(0, self.T, f"d_{c}") if self.cat.info(c).repeatable else self.m.NewBoolVar(f"d_{c}"))
                self.m.Add(use[c] <= have)
                ctx["distinct"].setdefault(c, []).append(use[c])
        if contested:
            self.node_use.append((ctx["section"], node, ctx.get("choice"), {c: use[c] for c in contested}))
        return use

    def _one_seat_each(self, seats: list[dict]):
        """A `distinct` group: each course answers at most one child (engine/distinct.py is the audit's side of this)."""
        by_course: dict[str, list] = {}
        for uses in seats:
            for c, vs in uses.items():
                one = self.m.NewBoolVar(f"seat_{c}")
                for v in vs:
                    if self.cat.info(c).repeatable:
                        self.m.Add(self.T * one >= v)
                    else:
                        self.m.AddImplication(v, one)          # the usual case, and much easier for the solver
                by_course.setdefault(c, []).append(one)
        for vs in by_course.values():
            if len(vs) > 1:
                self.m.AddAtMostOne(vs)

    def _in_window(self, node, lit, ctx):
        """`within_terms`: prefer to meet this in the student's first N regular terms, or, if those are over, as soon as possible. A strong
        preference and not a rule, so a student who is late still gets a plan."""
        regular = [t for t, sl in enumerate(self.slots) if not sl.spec.optional]
        last = regular[min(node.within_terms, len(regular)) - 1]
        ahead = [t for t in regular if t >= self.first_free]
        if not ahead:
            return
        on_time = self.m.NewBoolVar("on_time")
        plain = {"term": max(last, ahead[0]), "owner": None, "strict": False, "mode": "window"}
        self.m.AddImplication(on_time, lit)
        if self.compile(node.model_copy(update={"within_terms": None}), on_time, plain):
            self.late.append(1 - on_time)

    def _contested(self, node, ctx, members) -> set[str]:
        """Which of these courses cannot also count for another requirement: those an "additional" requirement of the program could use
        (engine/additional.py), when this node is that requirement or competes with it."""
        out: set[str] = set()
        if ctx.get("mode") == "req":
            for u, pool in ctx.get("units", ()):
                if id(node) in u.ids or competes(u, ctx["section"], node):
                    out |= pool & set(members)
        return out

    def _bundle_vars(self, node, bundles, use, ctx, rel) -> dict:
        """One variable per lecture + lab bundle. As in the audit, a course completes one bundle only, and a complete bundle's courses do not also count alone."""
        packs, by_course = {}, {}
        for b in bundles:
            haves = self._use_vars(node, b, ctx, rel)
            v = self.m.NewBoolVar("bundle")
            for c in b:
                self.m.Add(v <= haves[c])
                by_course.setdefault(c, []).append(v)
            packs["+".join(b)] = (v, sum(self.cr_of(c) for c in b))
            alone = [c for c in b if c in use]
            if alone:
                whole = self.m.NewBoolVar("whole")
                self.m.Add(whole >= sum(haves[c] for c in b) - len(b) + 1)
                for c in alone:
                    u = self.m.NewBoolVar(f"alone_{c}")
                    self.m.Add(u <= use[c])
                    self.m.Add(u + whole <= 1)
                    use[c] = u
        for vs in by_course.values():
            if len(vs) > 1:
                self.m.Add(sum(vs) <= 1)
        return packs

    def _count(self, lit, members, k, use, packs, credits: bool, caps=()):
        use = {**use, **{n: v for n, (v, _) in packs.items()}}
        size = lambda c: packs[c][1] if c in packs else self.cr_of(c)
        w = size if credits else (lambda c: 1)
        # Under a credit maximum the engine counts whole courses: two 3-credit courses under "at most 4" earn 3, not 4, and a course taken
        # twice under "at most 3" is one course.
        for sub, mx, cap_credits in caps:
            if cap_credits and sub:
                for c in sub:
                    counted = self.m.NewIntVar(0, self.T, f"counted_{c}")
                    self.m.Add(counted <= use[c])
                    use[c] = counted
                self.m.Add(sum((size(c) * use[c] for c in sub), 0) <= mx)
        total = sum((w(c) * use[c] for c in members), 0)
        for sub, mx, cap_credits in caps:
            if cap_credits or not sub:
                continue                      # done above
            if credits:
                # "at most N of these courses" while counting credits: the engine credits N courses, and may pick the smallest ones,
                # so only N times the smallest credit value among them is safe to count
                mx = mx * min(packs[c][1] if c in packs else self.cr_of(c) for c in sub)
            excess = self.m.NewIntVar(0, 10_000, "excess")
            self.m.Add(excess >= sum((w(c) * use[c] for c in sub), 0) - mx)
            total = total - excess
        self.ge(lit, total, k)

    def cr_of(self, c):
        return _iround(self.cat.info(c).credits_min)

    def _claim_vars(self, members, ctx, rel):
        owner = ctx["owner"] or "_"
        us = {}
        for c in members:
            u = self.m.NewBoolVar(f"u_{c}")
            have = self.have(c, rel)
            if isinstance(have, int):
                if have == 0:
                    self.m.Add(u == 0)
            else:
                self.m.Add(u <= have)
            us[c] = u
            self.owner_use.setdefault(c, {}).setdefault(owner, []).append(u)
        return us

    # ------------------------------------------------------------ whole model
    def compile_programs(self):
        self.owner_use: dict[str, dict[str, list]] = {}
        for slug, rules in self.rules.items():
            units = [(u, self._could_use(u)) for u in own_course_units(rules, self.cat)]
            self.own_keys |= {u.node.label for u, _ in units if isinstance(u.node, SelectNode) and u.node.label}
            self.node_use: list[tuple] = []          # (section, node, the "one of these" group it is an option of, {course: variable}) wherever an additional requirement competes
            groups: dict[str, dict[str, list]] = {}
            for sec in rules.sections:
                if sec.optional or (sec.when and evaluate_applicability(sec.when, self.student, self.cat.rep) is False):
                    continue
                if sec.exempt_if and evaluate_applicability(sec.exempt_if, self.student, self.cat.rep) is True:
                    continue
                if sec.alternative_of:
                    groups.setdefault(sec.alternative_of, {}).setdefault(sec.track or sec.name, []).append(sec)
                    continue
                ctx = {"term": None, "owner": f"{slug}:{sec.name}", "strict": sec.double_count == "forbidden", "mode": "req", "must": True, "section": sec, "units": units}
                skey = f"{slug}: {sec.name}"
                root = sec.root
                parts = [(None, root)]
                if self.relax or self.drop:
                    # requirements that can be told apart (a named selection, or a single course) are judged one at a time
                    if isinstance(root, GroupNode) and root.type == "all_of" and root.when is None and root.exempt_if is None:
                        parts = [((c.label if isinstance(c, SelectNode) else c.code if isinstance(c, CourseNode) else None), c) for c in root.children]
                lit_sec = None
                for key, node in parts:
                    key = key or skey
                    if key in self.drop:
                        self.skipped.setdefault(key, "it cannot be met together with the other requirements in this plan")
                        continue
                    if not self.relax:
                        self.compile(node, self.true, ctx)
                        continue
                    if key == skey and lit_sec is not None:
                        lit = lit_sec
                    else:
                        lit = self.m.NewBoolVar(f"req_{len(self.soft)}")
                        self.soft.append((key, lit))
                        if key == skey:
                            lit_sec = lit
                    self.compile(node, lit, ctx)
            for g, tracks in groups.items():
                tv = {t: self.m.NewBoolVar(f"track_{g}_{t}") for t in tracks}
                self.m.Add(sum(tv.values()) == 1)
                for t, secs in tracks.items():
                    for sec in secs:
                        self.compile(sec.root, tv[t], {"term": None, "owner": f"{slug}:{sec.name}", "strict": sec.double_count == "forbidden", "mode": "req", "section": sec, "units": units})
            for u, _ in units:
                mine = [use for _, n, _, use in self.node_use if id(n) in u.ids]
                others = [(choice, use) for sec, n, choice, use in self.node_use if id(n) not in u.ids and competes(u, sec, n)]
                for a in mine:
                    for _, b in others:
                        for c in a.keys() & b.keys():
                            self.m.Add(a[c] + b[c] <= self.have(c, None))      # 1, or once per term taken for a repeatable course
                # the audit settles each "one of these" group on its own, so do not lean on one course answering two of them
                picks = [(choice, use) for choice, use in others if choice is not None]
                for i, (g, a) in enumerate(picks):
                    for h, b in picks[i + 1:]:
                        if g != h:
                            for c in a.keys() & b.keys():
                                self.m.Add(a[c] + b[c] <= self.have(c, None))
        self.compile_limit_constraints()
        for c, by_owner in self.owner_use.items():
            if len(by_owner) > 1:
                vs = []
                for owner, us in by_owner.items():
                    v = self.m.NewBoolVar(f"own_{c}")
                    for u in us:
                        self.m.Add(v >= u)
                    vs.append(v)
                self.m.Add(sum(vs) <= 1)

    def _could_use(self, unit) -> set[str]:
        """Course classes an additional requirement could count."""
        out: set[str] = set()
        for n in walk(unit.node):
            if isinstance(n, CourseNode):
                out.update(self.cat.rep(c) for c in [n.code, *n.aliases, *n.formerly])
            elif isinstance(n, SelectNode):
                out.update(self._members(n))
                out.update(c for b in self._bundles(n) for c in b)
        return out

    def compile_limit_constraints(self):
        """Constraints that carry `limits` ("at most one first-year seminar", "at least two courses above 400") count courses across the
        whole program, so they are modelled over every course the plan holds. Same reading as the audit (`engine/audit.py`)."""
        from degreebuddy.engine.pool import match_filter
        cat = self.cat
        for slug, rules in self.rules.items():
            program_courses: set[str] | None = None        # courses this program's requirements could count (built on first use)
            for c in rules.constraints:
                if not c.limits or (c.when is not None and evaluate_applicability(c.when, self.student, cat.rep) is not True):
                    continue
                if c.kind == "credit_source":
                    continue                               # a limit on transfer credit: every course a plan adds is taken here
                for lim in c.limits:
                    hit = lambda u: cat.info(u) and any(match_filter(f, cat.info(u), cat) for f in lim.where) and not any(match_filter(f, cat.info(u), cat) for f in lim.exclude)
                    mem = [u for u in self.universe if hit(u)]
                    n = sum((self.have(u, None) for u in mem), 0)
                    cr = sum((self.cr_of(u) * self.have(u, None) for u in mem), 0)
                    if lim.max_courses is not None:
                        self.at_most(n, lim.max_courses)
                    if lim.max_credits is not None:
                        self.at_most(cr, _iround(lim.max_credits))
                    if lim.min_courses is None and lim.min_credits is None:
                        continue
                    # a minimum counts only courses the program itself uses ("three of the eight major courses at 400+"), not any elective
                    if program_courses is None:
                        program_courses = set()
                        for sec in rules.sections:
                            for node in walk(sec.root):
                                if isinstance(node, CourseNode):
                                    program_courses.update(cat.rep(x) for x in [node.code, *node.aliases, *node.formerly])
                                elif isinstance(node, SelectNode):
                                    program_courses.update(self._members(node))
                    pm = [u for u in mem if u in program_courses]
                    pn = sum((self.have(u, None) for u in pm), 0)
                    pcr = sum((self.cr_of(u) * self.have(u, None) for u in pm), 0)
                    for expr, k in ((pn, lim.min_courses), (pcr, None if lim.min_credits is None else _iround(lim.min_credits))):
                        if k is not None and not isinstance(expr, int):
                            self.m.Add(expr >= k)

    def compile_course_order(self):
        """Constraint kind course_order: each listed course is taken no later than the next one listed (when both are in the plan)."""
        def where(c):
            rep = self.cat.rep(c)
            return self.fixed_term.get(rep), {t: self.x[rep, t] for t in range(self.T) if (rep, t) in self.x}
        for rules in self.rules.values():
            for con in rules.constraints:
                if con.kind != "course_order" or len(con.codes) < 2:
                    continue
                for a, b in zip(con.codes, con.codes[1:]):
                    fa, xa = where(a); fb, xb = where(b)
                    for ta, va in xa.items():
                        if fb is not None and ta > fb:
                            self.m.Add(va == 0)
                        for tb, vb in xb.items():
                            if ta > tb:
                                self.m.Add(va + vb <= 1)
                    for tb, vb in xb.items():
                        if fa is not None and tb < fa:
                            self.m.Add(vb == 0)

    def compile_mutual_exclusions(self):
        """Constraint kind mutually_exclusive ("credit is allowed for ANS 105 or ANS 110, but not both"): at most one of the listed classes is held."""
        for rules in self.rules.values():
            for con in rules.constraints:
                if con.kind != "mutually_exclusive" or len(con.codes) < 2:
                    continue
                if con.when is not None and evaluate_applicability(con.when, self.student, self.cat.rep) is False:
                    continue
                reps = sorted({self.cat.rep(c) for c in con.codes})
                if sum(1 for r in reps if r in self.fixed_reps) >= 2:
                    continue                          # the student already holds both; nothing the plan can change
                expr = sum((self.have(r, None) for r in reps), 0)
                if not isinstance(expr, int):
                    self.m.Add(expr <= 1)

    def compile_requisites(self):
        for c in self.cands:
            r = self.cat.requisites_for(c)
            info = self.cat.info(c)
            if r is None:
                if info.requisites_text.strip():
                    self.flags.setdefault(c, []).append("Prerequisites not checked (not machine-read yet).")
                continue
            if r.unparsed:
                self.flags.setdefault(c, []).append("Part of the prerequisites could not be read.")
            if r.root is None:
                continue
            for t in range(self.T):
                if (c, t) in self.x:
                    self.compile(r.root, self.x[c, t], {"term": t, "owner": None, "strict": False, "mode": "prereq", "self": self.cat.rep(c)})

    def finish(self):
        m, opt, cat = self.m, self.opt, self.cat
        self.elective_credits = opt.elective_credits if opt.elective_credits is not None else cat.cfg.elective_credits
        el_cr = _iround(self.elective_credits)
        # the school default, or more if a tracked program states a higher total (e.g. "the degree program requires 124 hours")
        stated = max((c.value for r in self.rules.values() for c in r.constraints if c.kind == "min_total_credits" and c.value), default=0)
        total = max(cat.cfg.degree_credits or 0, stated)
        deg = _iround(total) if total else None
        self.e = {}
        self.load = {}
        self.used = {}
        light = _iround(opt.light_cap if opt.light_cap is not None else cat.cfg.light_cap)
        for t, sl in enumerate(self.slots):
            if t < self.first_free and not self.fixed_cr.get(t):
                continue
            cap = _iround(sl.spec.credit_max)
            if opt.load == "light" and not sl.spec.optional:
                cap = min(cap, light)
            if not sl.spec.optional:
                if opt.max_credits is not None:
                    cap = min(cap, _iround(opt.max_credits))
                if sl.spec.name in opt.light_seasons:
                    cap = min(cap, light)
                cap = max(cap, _iround(sl.spec.credit_min))     # a preference never makes a term smaller than full-time
            cap = max(cap, self.fixed_cr.get(t, 0))
            free_term = t >= self.first_free and not (sl.spec.optional and opt.summers == "no")
            if free_term and deg:
                self.e[t] = m.NewIntVar(0, 6, f"e_{t}")
            items = [self.cr[c] * self.x[c, t] for c in self.cands if (c, t) in self.x]
            expr = sum(items, 0) + self.fixed_cr.get(t, 0) + (el_cr * self.e[t] if t in self.e else 0)
            self.load[t] = m.NewIntVar(0, cap, f"load_{t}")
            m.Add(self.load[t] == expr)
            u = m.NewBoolVar(f"used_{t}")
            for c in self.cands:
                if (c, t) in self.x:
                    m.Add(u >= self.x[c, t])
            if t in self.e:
                m.Add(self.e[t] <= 6 * u)
            if self.fixed_cr.get(t):
                m.Add(u == 1)
            self.used[t] = u
        # contiguous use of regular terms, and full-time loads except in the last term used
        regs = [t for t in sorted(self.used) if not self.slots[t].spec.optional]
        for a, b in zip(regs, regs[1:]):
            if b >= self.first_free:
                m.Add(self.used[a] >= self.used[b])
                lo = _iround(self.slots[a].spec.credit_min)
                if a >= self.first_free and a in self.e:      # only enforceable when free electives can top the term up
                    m.Add(self.load[a] >= lo).OnlyEnforceIf(self.used[b])
        # a student who starts in a regular entry term is enrolled in it: no empty first term
        if self.first_free == 0 and 0 in self.e and not self.slots[0].spec.optional:
            m.Add(self.load[0] >= _iround(self.slots[0].spec.credit_min))
        # degree total
        if deg:
            total = sum(self.load.values(), 0) + sum(v for t, v in self.fixed_cr.items() if t not in self.load)
            self.excess = m.NewIntVar(0, 100000, "excess")
            m.Add(total >= deg)
            m.Add(self.excess == total - deg)
        else:
            self.excess = None
        # objective. "fast": fewest regular terms, nothing else matters. "balanced"/"light": prefer evening out loads over finishing sooner.
        fast = opt.load == "fast"
        w_term = 20000 if fast else 500
        w_sum = {"no": 0, "avoid": 12000 if fast else 3000, "use": 200}[opt.summers]
        obj = []
        for t, u in self.used.items():
            if t >= self.first_free:
                obj.append((w_sum if self.slots[t].spec.optional else w_term) * u)
        if self.excess is not None:
            obj.append(6 * self.excess)
        obj += [(15000 if fast else 3000) * v for v in self.late]
        mx = m.NewIntVar(0, 100000, "maxload")
        for t, ld in self.load.items():
            if t >= self.first_free and not self.slots[t].spec.optional:
                m.Add(mx >= ld)
        obj.append((0 if fast else 40) * mx)
        if not fast:
            # balance difficulty, not just credits: an upper-level course counts for more than an intro course, so one term does not get
            # four hard courses while another gets five easy ones
            wl: dict[int, list] = {}
            for (c, t), v in self.x.items():
                if not self.slots[t].spec.optional:
                    wl.setdefault(t, []).append(difficulty(self.cr[c], cat.info(c).level) * v)
            mxw = m.NewIntVar(0, 100000, "maxweighted")
            for t, terms_ in wl.items():
                m.Add(mxw >= sum(terms_))
            obj.append(4 * mxw)
        if fast:
            for t, ld in self.load.items():
                if t >= self.first_free:
                    obj.append((t + 1) * ld)                  # gentle push toward earlier terms
        # courses should sit near their level: 100s early, 400s late (electives are free to go anywhere)
        prog, seen_regular = {}, 0
        for t, sl in enumerate(self.slots):
            prog[t] = seen_regular
            seen_regular += not sl.spec.optional
        # gateway courses first: the more planned courses (directly or through a chain) need a course, the earlier it should go
        dependents = self._dependents()
        for (c, t), v in self.x.items():
            d = dependents.get(c, 0)
            if d and t:
                obj.append(min(d, 8) * (40 if fast else 8) * t * v)       # fast mode's objective is ~40x larger, so is its tolerance
        for (c, t), v in self.x.items():
            p = self._pattern(c)
            if p and p.label in ("rare", "new") and c not in self.student_reps:
                obj.append((250 if fast else 50) * v)               # avoid courses that ran once or twice when anything else will do
            lvl = cat.info(c).level or 100
            if lvl >= 600:
                obj.append((125 if fast else 25) * v)         # graduate-level courses are a last resort in an undergraduate plan (BIOS 650 where STOR 155 was an option)
            if c in self.seeds:
                obj.append((abs(lvl - (100 + 50 * prog[t])) // 50) * 3 * v)       # a course a requirement names sits near its level: 100s early, 400s late
            else:
                # a filler pick (any course in a pool will do): the student would rather take an intro course than a 400-level seminar, one with no
                # prerequisites (those pull in extra required courses), and one in a subject the plan already uses
                scale = 5 if fast else 1
                obj.append(scale * (max(0, lvl - 200) // 100 * 10 + (6 if self._has_prereqs(c) else 0) + (0 if c.split()[0] in self.named_subjects else 4)) * v)
            obj.append(int(abs(cat.info(c).credits_min - 3.0) * 4) * v)          # prefer ordinary ~3-credit courses over 1-credit labs / 6-credit intensives when a pool allows either
        m.Minimize(sum(obj))

    def _has_prereqs(self, c: str) -> bool:
        r = self.cat.requisites_for(c)
        return r is not None and r.root is not None

    def _dependents(self) -> dict[str, int]:
        """For each candidate course, how many other candidates need it, directly or through a chain of prerequisites."""
        cat = self.cat
        needs: dict[str, set[str]] = {}                 # course -> the courses it requires
        for c in self.cands:
            r = cat.requisites_for(c)
            if r is None or r.root is None:
                continue
            for n in walk(r.root):
                if isinstance(n, CourseNode):
                    needs.setdefault(c, set()).update(cat.rep(x) for x in [n.code, *n.aliases, *n.formerly] if cat.rep(x) != c)
        count: dict[str, int] = {}
        for c in self.cands:
            seen, stack = set(), list(needs.get(c, ()))
            while stack:
                x = stack.pop()
                if x in seen or x == c:
                    continue
                seen.add(x)
                stack.extend(needs.get(x, ()))
            for x in seen:
                count[x] = count.get(x, 0) + 1
        return count

    def solve(self):
        def solver(seconds: float) -> cp_model.CpSolver:
            s = cp_model.CpSolver()
            s.parameters.max_time_in_seconds = seconds
            s.parameters.num_workers = 8
            s.parameters.random_seed = self.seed
            return s
        s = solver(self.opt.time_limit_s)
        if self.soft:
            # Only the number of requirements met matters here. (Asking the solver for a conflict set instead is not safe: the set it
            # returns is valid but not minimal, and is often simply every requirement.)
            # keep as many as possible; between equal choices, leave out an "additional" requirement rather than the one it adds to
            n = len(self.soft) + 1
            self.m.Maximize(sum((n - (key in self.own_keys)) * lit for key, lit in self.soft))
        if not self.soft:
            s.parameters.relative_gap_limit = 0.02 if len(self.x) > 1000 else 0.0   # the objective is only soft preferences; stop once within 2% of optimal instead of proving it (15 s -> 2 s on large pools)
        # a good plan is found early and the rest of the time goes on proving how good it is: take what there is after POLISH_S, and only go on if there is none
        if not self.soft and self.opt.time_limit_s > POLISH_S:
            first = solver(POLISH_S)
            first.parameters.relative_gap_limit = s.parameters.relative_gap_limit
            st = first.Solve(self.m)
            if st != cp_model.UNKNOWN:
                self.solver, self.st = first, st
                left = sum(first.Value(v) for v in self.late) if st == cp_model.FEASIBLE else 0
                if left:
                    # time ran out with a first-year requirement still late: ask for a plan without that, and keep this one if there is none
                    m = self.m.Clone()
                    m.Add(sum(self.late) < left)
                    again = solver(POLISH_S / 2)
                    again.parameters.relative_gap_limit = s.parameters.relative_gap_limit
                    if again.Solve(m) in (cp_model.OPTIMAL, cp_model.FEASIBLE):
                        self.solver = again
                return st
        st = s.Solve(self.m)
        self.solver, self.st = s, st
        return st


def _prune(node, drop: set[str], owner: str | None = None):
    """The requirement tree without the courses the planner could not schedule (None if nothing is left)."""
    if isinstance(node, CourseNode):
        return None if node.code in drop else node
    if isinstance(node, SelectNode):
        if _select_name(node, owner) in drop:                                       # selections are skipped under their name
            return None
        sub = [x for x in node.sub if (x.min_courses is None and x.min_credits is None) or _slice_name(node, x, owner) not in drop]
        return node if len(sub) == len(node.sub) else node.model_copy(update={"sub": sub})
    if isinstance(node, (GroupNode, NOfNode)):
        kids = [k for k in (_prune(c, drop, owner) for c in node.children) if k is not None]
        if not kids:
            return None
        return node.model_copy(update={"children": kids, **({"n": min(node.n, len(kids))} if isinstance(node, NOfNode) else {})})
    return node


def _without_skipped(cat: CatalogView, drop: set[str], relaxed: frozenset[str] = frozenset()) -> CatalogView:
    """A view of the catalog whose program rules and requisites ignore `drop`, used only to verify the plan."""
    if not drop:
        return cat
    v = copy.copy(cat)
    progs = {}
    for slug, p in cat.programs.items():
        if p.rules is None:
            progs[slug] = p
            continue
        secs = []
        for sec in p.rules.sections:
            if f"{slug}: {sec.name}" in drop:
                continue                       # a whole section the planner had to leave out
            root = _prune(sec.root, drop, f"{slug}:{sec.name}")
            if root is not None:
                secs.append(sec.model_copy(update={"root": root}))
        progs[slug] = dataclasses.replace(p, rules=p.rules.model_copy(update={"sections": secs}))
    v.programs = progs
    unsched = drop - relaxed                   # courses left out of a requirement only (`relaxed`) are still schedulable as prerequisites
    v.requisites = {c: (r.model_copy(update={"root": _prune(r.root, unsched)}) if r.root is not None else r) for c, r in cat.requisites.items()}
    return v


def _open_in(audits) -> set[str]:
    """Labels and course codes of everything the audits still call unmet. A choice that is met has no open options."""
    out: set[str] = set()
    def visit(r):
        if r.status in (Status.UNSATISFIED, Status.PARTIAL):
            out.update(x for x in (r.label, r.text) if x)
            for c in r.children:
                visit(c)
    for a in audits:
        for s in a.sections:
            if s.result.status in (Status.UNSATISFIED, Status.PARTIAL):
                out.update((s.name, f"{a.slug}: {s.name}"))
            visit(s.result)
    return out


def _still_open(res: PlanResult) -> list[str]:
    still = [s["label"] or s["name"] for a in res.audits for s in a["sections"] if s["status"] in (Status.UNSATISFIED.value, Status.PARTIAL.value)]
    still += [c["text"][:80] for a in res.audits for c in a["constraints"] if c["status"] == "unsatisfied"]
    return list(dict.fromkeys(still))


def _summary(res: PlanResult) -> str:
    """One honest line about a plan that passed the checks. It reads the audits the student sees, so a requirement that was left out is
    never described as satisfied."""
    still = _still_open(res)
    if still:
        names = ", ".join(still[:3]) + (f" and {len(still) - 3} more" if len(still) > 3 else "")
        return f"This plan does not cover every requirement yet. Still open: {names}. See the notes for what was left out, and check with your advisor."
    if res.skipped or any(not a["percent"] for a in res.audits):
        return "Auto-plan left some items out because it could not schedule or check them. See the notes, and check them with your advisor."
    return "Every requirement the engine can check is satisfied." + (" Some items still need a person to confirm; see the notes." if res.status != "ok" else "")


def generate_plan(cat: CatalogView, student: StudentRecord, programs: list[str], options: PlanOptions | None = None) -> PlanResult:
    """Plan, then let the audit judge the result: a course that would earn no credit (over a cap that nothing else uses) is forbidden and the
    plan is solved again, so Auto-plan never hands back credits the audit rejects (ROADMAP Phase 1)."""
    forbid: frozenset[str] = frozenset()
    # First try with every capped requirement capped over ALL its members (courses named outright stay free): this almost always
    # gives a clean plan in one solve. If that cannot be met, fall back to capping only the courses that exist to fill the pool.
    hard: frozenset[str] = frozenset({"*"})
    best = _generate_once(cat, student, programs, options, forbid, hard)
    if best.status in ("infeasible", "error"):
        hard = frozenset()
        best = _generate_once(cat, student, programs, options, forbid, hard)
    for _ in range(2):                               # the audit judges the answer: forbid whatever still earns no credit and solve again
        useless = {cat.rep(n["code"]) for n in best.no_credit}
        if not useless:
            break
        nf, nh = forbid | useless, hard | {p for n in best.no_credit for p in n.get("pools", [])}
        again = _generate_once(cat, student, programs, options, nf, nh)
        if again.status in ("infeasible", "error"):
            break                                   # that would break a requirement; keep the previous answer and its warning
        forbid, hard, best = nf, nh, again
    if best.status in ("failed_verification", "infeasible") and (options is None or options.lock_planned):
        opt = options or PlanOptions()
        cal = Calendar.from_cohort(cat.cfg.terms, student.profile.cohort)
        first = next((s.ordinal for s in cal.slots(cal.regular_horizon(20)) if s.open_on(opt.today)), 0) if cal and opt.today else 0
        best.conflicts = conflicts(cat, student, best, first)
        if best.conflicts:
            n = len(best.conflicts)
            best.message = f"{n} course{'s' if n > 1 else ''} you placed {'have' if n > 1 else 'has'} a prerequisite problem, so we could not build a plan around {'them' if n > 1 else 'it'}."
    if best.status == "failed_verification" and not best.conflicts:
        # Now and then the model accepts a combination the audit reads differently (two requirements sharing a list). The student's plan is
        # not the cause, and another equally good plan nearly always passes: look for one before giving up.
        for seed in (2, 3):
            again = _generate_once(cat, student, programs, options, forbid, hard, seed)
            if again.status in ("ok", "verified_with_gaps") and not again.no_credit:
                return again
    return best


def conflicts(cat: CatalogView, student: StudentRecord, result: PlanResult, first_open: int) -> list[dict]:
    """The student's own placed courses whose requisites are not met, when a plan built around them fails. Only courses in terms that are still
    open: those are the ones that can be moved."""
    mine = {cat.rep(e.code): e for e in student.enrollments if e.status == "planned" and e.term >= first_open}
    out: dict[str, dict] = {}
    for i in [*result.issues, *(x.to_dict() for x in validate_plan(cat, student))]:
        rep = cat.rep(i["code"]) if i.get("code") else None
        if i["severity"] == "error" and rep in mine and rep not in out:
            out[rep] = {"code": mine[rep].code, "term": mine[rep].term, "text": i["message"].split(": ", 1)[-1]}
    return sorted(out.values(), key=lambda x: (x["term"], x["code"]))


def _generate_once(cat: CatalogView, student: StudentRecord, programs: list[str], options: PlanOptions | None, forbid: frozenset[str], hard_caps: frozenset[str] = frozenset(), seed: int = 1) -> PlanResult:
    opt = options or PlanOptions()
    missing = [p for p in programs if p not in cat.programs or cat.programs[p].rules is None]
    student = StudentRecord(list(student.enrollments), StudentProfile(**{**student.profile.__dict__, "programs": set(student.profile.programs) | set(programs)}), dict(student.terms))
    def build(drop: frozenset[str] = frozenset(), relax: bool = False, o: PlanOptions | None = None) -> "_Model":
        M = _Model(cat, student, [p for p in programs if p not in missing], o or opt, drop, relax, forbid, hard_caps)
        M.seed = seed
        M.build_universe(); M.build_vars(); M.compile_programs(); M.compile_course_order(); M.compile_mutual_exclusions(); M.compile_requisites(); M.finish()
        return M
    try:
        M = build()
    except ValueError as e:
        return PlanResult("error", message=str(e))
    st = M.solve()
    if st == cp_model.INFEASIBLE and "*" in hard_caps:
        return PlanResult("infeasible", message="With every capped requirement capped there is no plan; the caller falls back to capping only the courses that exist to fill a pool.")
    drop: frozenset[str] = frozenset()
    proven = False
    # infeasible: keep as many requirements as can be met together, leave the others out and say so. If the plan only needs more time than
    # the student allowed, say that instead of dropping requirements.
    if st == cp_model.INFEASIBLE and build(o=dataclasses.replace(opt, regular_terms=opt.regular_terms + 8, summers="use")).solve() not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        R = build(relax=True)
        rst = R.solve()
        if rst in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            drop = frozenset(key for key, lit in R.soft if not R.solver.Value(lit))
            proven = rst == cp_model.OPTIMAL
            if drop:
                M = build(drop)
                for k, v in M.x.items():            # start from the plan just found, so this solve cannot come back empty-handed
                    if k in R.x:
                        M.m.AddHint(v, R.solver.Value(R.x[k]))
                st = M.solve()
    if not proven and 0 < len(drop) <= 6 and st in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for key in sorted(drop):           # the solver ran out of time before proving this is the fewest: put each requirement back if the plan survives it
            M2 = build(drop - {key}, o=dataclasses.replace(opt, time_limit_s=min(opt.time_limit_s, 5)))
            if M2.solve() in (cp_model.OPTIMAL, cp_model.FEASIBLE):
                drop, M = drop - {key}, M2
        st = M.st
    stats = {"candidates": len(M.cands), "variables": len(M.x), "solver": M.solver.StatusName(st), "seconds": round(M.solver.WallTime(), 2)}
    res = PlanResult("infeasible", stats=stats, assumptions=sorted(M.assumptions))
    res.skipped = [{"code": c, "reason": w} for c, w in sorted(M.skipped.items())]
    if missing:
        res.assumptions.append(f"No machine-readable requirements yet for: {', '.join(missing)} (left out of the plan).")
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        res.message = ("No plan fits these settings. Try allowing summers, more terms, or a faster load." + (f" {' and '.join(M.empty_past)} is over and has no courses in it: if you took classes then, import your transcript first." if M.empty_past else "")
                       if st == cp_model.INFEASIBLE else "The solver ran out of time before finding a plan; try again with fewer programs or more time.")
        return res
    # ---- extract
    items: list[PlannedItem] = []
    for (c, t), v in M.x.items():
        if M.solver.Value(v):
            info = cat.info(c)
            items.append(PlannedItem(info.code, info.title, info.credits_min, t, "course", M.flags.get(c, [])))
    for t, ev in M.e.items():
        n = M.solver.Value(ev)
        for _ in range(n):
            items.append(PlannedItem(None, "Free elective", M.elective_credits, t, "free_elective"))
    items.sort(key=lambda i: (i.term, i.code or "~"))
    res.items = items
    res.first_term = M.first_free
    res.blank_credits = sum(i.credits for i in items if i.kind == "free_elective")
    if opt.use_offerings and cat.offerings:
        from degreebuddy.offerings import describe
        for i in items:
            p = i.code and cat.offering_for(i.code)
            if p and p.label in ("rare", "new") and cat.rep(i.code) not in M.student_reps:
                res.offering_notes.append({"code": i.code, "term": i.term, "label": p.label, "text": (describe(p) or "") + ". Check the schedule of classes and keep a backup in case it does not run."})
        res.assumptions = [a for a in res.assumptions if "does not say which terms" not in a] + ["Offering history: courses with no sections in recent terms are not scheduled, and fall-only or spring-only courses are placed in their season. This is history, not a promise; check the schedule of classes before you register."]
    res.terms_used = len({i.term for i in items if not M.slots[i.term].spec.optional})
    # ---- verify with the engine (the source of truth)
    rec = StudentRecord(list(M.fixed_enr), student.profile, student.terms,
                        sum(i.credits for i in items if i.kind == "free_elective"))
    have = {(cat.rep(e.code), e.term) for e in rec.enrollments}
    have_any = {cat.rep(e.code) for e in rec.enrollments}
    for i in items:
        if not i.code:
            continue
        key = (cat.rep(i.code), i.term)
        if key in have or (cat.rep(i.code) in have_any and not (cat.info(i.code) and cat.info(i.code).repeatable)):
            continue
        rec.enrollments.append(Enrollment(i.code, i.term, "planned")); have.add(key)
    bad: list[str] = []
    vcat = _without_skipped(cat, set(M.skipped), drop)        # requirements the planner had to leave out must not fail the check
    record = lambda: StudentRecord(list(rec.enrollments), student.profile, rec.terms, rec.unassigned_credits)
    checked, no_credit = audit_programs(vcat, record(), list(M.programs))
    # the audit shown to the student is the real one: requirements that were left out still read as unmet there
    shown, shown_nc = (checked, no_credit) if vcat is cat else audit_programs(cat, record(), list(M.programs))
    res.audits = [a.to_dict() for a in shown]
    res.no_credit = shown_nc
    # most of what was left out is one option of a choice the plan met another way, or an old prerequisite code: only what is still unmet matters
    unmet = _open_in(shown)
    if vcat is not cat:            # and a prerequisite that a course in this plan still lacks
        lacking = " ".join(str(i.to_dict()) for i in validate_plan(cat, rec) if i.severity == "error")
        unmet |= {x["code"] for x in res.skipped if re.search(rf"\b{re.escape(x['code'])}\b", lacking)}
    res.skipped = [x for x in res.skipped if x["code"] in unmet or x["code"].split(": at least ")[0] in unmet]
    if res.skipped:
        res.assumptions.append("Left out because the planner cannot schedule them: " + "; ".join(f"{x['code']} ({x['reason']})" for x in res.skipped) + ". Check these with your advisor.")
    gaps: list[str] = []
    # leaving courses out can make a shortened option of a choice look finished, and so use up a course: what the real audit calls met is met
    met = {(a.slug, s.name) for a in shown for s in a.sections if s.result.status not in (Status.UNSATISFIED, Status.PARTIAL)}
    for a in checked:
        for c in a.constraints:
            if c["status"] == "unsatisfied":
                if c.get("limits") and not any(l["over_max"] for l in c["limits"]):
                    gaps.append(f"{a.slug}: {c['text'][:80]}")       # an unmet minimum the planner cannot fully model (e.g. it spans alternative tracks)
                else:
                    bad.append(f"{a.slug}: {c['text'][:60]}")
        for s in a.sections:
            if s.result.status in (Status.UNSATISFIED, Status.PARTIAL) and (a.slug, s.name) not in met:
                bad.append(f"{a.slug}: {s.name}")
    bad += [f"{n['code']} would earn no credit ({n['why']})" for n in no_credit]
    issues = validate_plan(vcat, rec)
    res.issues = [i.to_dict() for i in issues if i.severity != "info"]
    errs = [i for i in issues if i.severity == "error"]
    if bad or errs:
        res.status = "failed_verification"
        res.message = "The planner's proposal did not pass the rules engine, so it should not be trusted: " + "; ".join(bad + [f"{i.code}: prerequisites" for i in errs])[:400]
    else:
        unknown = [a["slug"] for a in res.audits if a["status"] == "unknown"]
        if gaps:
            res.assumptions.append("Not fully planned, check these in your degree audit: " + "; ".join(gaps) + ".")
        res.status = "verified_with_gaps" if unknown or gaps or res.assumptions else "ok"
        res.complete = not res.skipped and not gaps and not _still_open(res) and all(a["percent"] for a in res.audits)
        res.message = _summary(res)
    return res
