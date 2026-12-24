"""The "take it later" option: what happens to a plan when a planned course is put off to a later term.

The lost course goes to a later term it is likely offered in. Every planned course that then misses a prerequisite or corequisite moves to the
first later term where it fits: its season, the credit limit and its own requisites all have to hold. When a term is full, one course from it may
come forward into a gap instead. Several starting terms are tried and the cheapest result is returned, so the cost shown is not inflated by a poor
repair. Costs are compared in this order: graduation, how many other courses move, how long the course itself waits.

The option is always returned, however costly. Offering history says when a course has run, not when it will, so anything unsure is in `reasons`."""
from __future__ import annotations
import dataclasses
from dataclasses import dataclass, field
from degreebuddy.core.terms import Calendar
from degreebuddy.engine import CatalogView, Enrollment, StudentRecord
from degreebuddy.engine.evaluate import enrollment_credits
from degreebuddy.engine.plan import _requisite_issues

REGULAR_TERMS = 8         # the usual length of a degree: the graduation term assumed for a plan that is not finished yet
MAX_STARTS = 4            # later terms tried for the lost course
LAST_ORDINAL = 40         # the API accepts terms up to here
SEVERITY = {"info": 0, "warning": 1, "error": 2}


@dataclass
class Move:
    code: str
    from_term: int
    to_term: int
    from_label: str
    to_label: str


@dataclass
class Wait:
    code: str
    from_term: int
    to_term: int
    to_label: str
    label: str                                              # flexible | watch | critical
    moves: list[Move] = field(default_factory=list)         # the OTHER courses that move
    graduation: dict = field(default_factory=dict)          # {"delayed", "terms", "from_label", "to_label", "assumed"}
    reasons: list[str] = field(default_factory=list)        # what to check first
    offering: dict | None = None

    def to_dict(self) -> dict:
        return dataclasses.asdict(self)


class _Terms:
    """What is known about each term ordinal: its calendar key, name, whether students may skip it, and its credit limit."""
    def __init__(self, cat: CatalogView, student: StudentRecord):
        self.cat, self.student = cat, student
        self.cal = Calendar.from_cohort(cat.cfg.terms, student.profile.cohort)

    def key(self, t: int) -> str | None:
        return self.cal.slot(t).key if self.cal else None

    def label(self, t: int) -> str:
        info = self.student.terms.get(t)
        return (info.label if info else "") or (self.cal.slot(t).label if self.cal else f"Term {t + 1}")

    def optional(self, t: int) -> bool:
        if self.cal:
            return self.cal.slot(t).spec.optional
        info = self.student.terms.get(t)
        return bool(info and info.kind != "regular")

    def limits(self, t: int) -> tuple[float, float]:
        info = self.student.terms.get(t)
        if info and info.credit_max is not None:
            return info.credit_min or 0.0, info.credit_max
        if self.cal and self.optional(t):
            return self.cal.slot(t).spec.credit_min, self.cal.slot(t).spec.credit_max
        return self.cat.cfg.term_credit_limits

    def graduation(self) -> tuple[int, bool]:
        """(the term the student graduates in, whether that is an assumption). A finished plan ends in its last planned term. One that does not reach
        the degree's credits yet says nothing about the end, so the usual eight regular terms are assumed."""
        es, need = self.student.enrollments, self.cat.cfg.degree_credits
        last = max([e.term for e in es if e.term >= 0], default=0)
        if self.cal and self.student.profile.graduation_term:
            stated = next((t for t in range(LAST_ORDINAL + 1) if self.key(t) == self.student.profile.graduation_term), None)
            if stated is not None:
                return max(last, stated), False
        have = sum(enrollment_credits(e, self.cat) for e in es) + self.student.unassigned_credits
        if need is None or have >= need or self.cal is None:
            return last, False
        usual = self.cal.regular_horizon(REGULAR_TERMS) - 1
        return max(last, usual), usual > last


class _Repair:
    """One plan being rearranged. `pos` holds each enrollment's term, by index: codes are not unique (a course may be repeated)."""
    def __init__(self, cat: CatalogView, student: StudentRecord, lost: int, terms: _Terms, offered, last: int):
        self.cat, self.student, self.lost, self.terms, self.offered, self.last = cat, student, lost, terms, offered, last
        self.es = student.enrollments
        self.start = self.es[lost].term
        self.credits = [enrollment_credits(e, cat) for e in self.es]
        self.movable = [i for i, e in enumerate(self.es) if e.status == "planned" and e.term >= self.start]
        self.against_history: set[int] = {i for i in self.movable if not any(self._runs(i, t) for t in range(self.start + 1, last + 1))}
        self.pos = [e.term for e in self.es]
        self.before = {i: self._issue(i) for i in self.movable}

    def reset(self) -> None:
        self.pos = [e.term for e in self.es]

    def record(self) -> StudentRecord:
        return dataclasses.replace(self.student, enrollments=[e if e.term == t else dataclasses.replace(e, term=t) for e, t in zip(self.es, self.pos)])

    def _runs(self, i: int, t: int) -> bool:
        key, code = self.terms.key(t), self.es[i].code
        if self.terms.optional(t):          # history covers the regular terms only: a summer counts when its schedule lists the course
            return key is not None and key in self.cat.announced_for(code)
        return self.offered(self.cat, code, key) is None

    def allowed(self, i: int, t: int) -> bool:
        return self._runs(i, t) or (i in self.against_history and not self.terms.optional(t))

    def _issue(self, i: int) -> tuple[int, str]:
        if self.cat.info(self.es[i].code) is None or self.cat.requisites_for(self.es[i].code) is None:
            return 0, ""
        rec, out = self.record(), []
        _requisite_issues(self.cat, rec, rec.enrollments[i], out)
        return max(((SEVERITY[x.severity], x.message) for x in out), default=(0, ""))

    def broken(self, i: int) -> bool:
        """The course lost something it had: a new problem, or a different thing left to confirm."""
        was, now = self.before[i], self._issue(i)
        return now[0] > was[0] or (now[0] == 1 and now[1] != was[1])

    def load(self, t: int) -> float:
        return sum(c for c, p in zip(self.credits, self.pos) if p == t)

    def fits(self, i: int) -> bool:
        """Whether the term course `i` now sits in is within its limit (a course alone in its term always fits)."""
        t = self.pos[i]
        return self.load(t) <= self.terms.limits(t)[1] or self.load(t) == self.credits[i]

    def make_room(self, i: int) -> bool:
        """Bring one course out of the full term `i` just joined, forward into a gap. Taking a course earlier cannot hurt what depends on it."""
        t = self.pos[i]
        for x in sorted((x for x in self.movable if x not in (i, self.lost) and self.pos[x] == t and self.es[x].term == t), key=lambda x: (self.credits[x], self.es[x].code)):
            for u in range(self.start, t):
                if not self.allowed(x, u):
                    continue
                self.pos[x] = u
                if self.fits(x) and self.fits(i) and not self.broken(x):
                    return True
                self.pos[x] = t
        return False

    def place(self, i: int, t: int, trade: bool) -> bool:
        old = self.pos[i]
        self.pos[i] = t
        if self.allowed(i, t) and (i == self.lost or not self.broken(i)) and (self.fits(i) or (trade and self.make_room(i))):
            return True
        self.pos[i] = old
        return False

    def run(self, start: int, trade: bool) -> list[int] | None:
        """Put the lost course in term `start` and repair the rest. Returns the courses no move could fix, or None if `start` has no room."""
        self.reset()
        if not self.place(self.lost, start, trade):
            return None
        stuck: list[int] = []
        for _ in range(8 * len(self.movable) + 8):           # each pass moves a course later or gives up on it
            hurt = next((i for i in sorted(self.movable, key=lambda i: (self.pos[i], self.es[i].code)) if i not in stuck and i != self.lost and self.broken(i)), None)
            if hurt is None:
                break
            if not any(self.place(hurt, t, trade) for t in range(self.pos[hurt] + 1, self.last + 1)):
                stuck.append(hurt)
        return stuck

    def others(self) -> list[int]:
        return [i for i in self.movable if i != self.lost and self.pos[i] != self.es[i].term]


def take_later(cat: CatalogView, student: StudentRecord, enr: Enrollment, offered) -> Wait:
    """The cheapest way to put off the planned course `enr`. `offered(cat, code, term_key)` says why history rules a term out, or None."""
    terms = _Terms(cat, student)
    lost = next(i for i, e in enumerate(student.enrollments) if e is enr)
    grad, assumed = terms.graduation()
    years = len(cat.cfg.terms)
    last = max(enr.term + 1, min(LAST_ORDINAL, max(grad, enr.term) + 4 * years))
    rep = _Repair(cat, student, lost, terms, offered, last)

    best = None
    tried = 0
    for start in range(enr.term + 1, last + 1):
        if tried >= MAX_STARTS or (best and (best[0][:3] == (0, 0, 0) or start > grad)):
            break
        if not rep.allowed(lost, start):
            continue
        found = False
        for trade in (False, True):
            stuck = rep.run(start, trade)
            if stuck is None:
                continue
            found = True
            end = max(rep.pos)
            cost = (len(stuck), max(0, end - grad), len(rep.others()), start)
            if best is None or cost < best[0]:
                best = (cost, list(rep.pos), stuck)
        tried += found
    if best is None:                                         # nowhere it fits: still answer, in the next term
        rep.reset()
        rep.pos[lost] = min(enr.term + 1, last)
        best = ((0, max(0, max(rep.pos) - grad), 0, rep.pos[lost]), list(rep.pos), [i for i in rep.movable if i != lost and rep.broken(i)])

    _, rep.pos, stuck = best
    to, end = rep.pos[lost], max(max(rep.pos), grad)
    moves = [Move(student.enrollments[i].code, student.enrollments[i].term, rep.pos[i], terms.label(student.enrollments[i].term), terms.label(rep.pos[i]))
             for i in sorted(rep.others(), key=lambda i: (rep.pos[i], student.enrollments[i].code))]
    delayed = end > grad
    graduation = {"delayed": delayed, "terms": sum(not terms.optional(t) for t in range(grad + 1, end + 1)), "from_label": terms.label(grad), "to_label": terms.label(end), "assumed": assumed}
    p = cat.offering_for(enr.code) if cat.offerings else None
    from degreebuddy.offerings import describe
    return Wait(enr.code, enr.term, to, terms.label(to), "critical" if delayed or stuck else "watch" if moves else "flexible", moves, graduation,
                _reasons(cat, rep, terms, stuck, p, describe), {"label": p.label, "text": describe(p)} if p and p.label else None)


def _reasons(cat: CatalogView, rep: _Repair, terms: _Terms, stuck: list[int], pattern, describe) -> list[str]:
    lost, es = rep.lost, rep.es
    code, to = es[lost].code, rep.pos[lost]
    out = []
    if terms.key(to) not in cat.announced_for(code):
        if lost in rep.against_history:
            out.append(f"We found no later term {code} is likely to run in, so ask the department when it will be taught.")
        elif pattern is None or pattern.label is None:
            out.append(f"We have no history of when {code} runs, so check that it is offered in {terms.label(to)}.")
        elif pattern.label in ("rare", "sometimes", "new"):
            out.append(f"{code} does not run every term ({describe(pattern)}), so check that it is offered in {terms.label(to)}.")
    if not rep.fits(lost):
        lo_hi = terms.limits(to)
        out.append(f"{terms.label(to)} would hold {rep.load(to):g} {cat.cfg.unit_label}, above the usual maximum of {lo_hi[1]:g}.")
    for i in rep.others():
        if i in rep.against_history:
            out.append(f"{es[i].code} has no later term it is likely to run in either: check before you rely on {terms.label(rep.pos[i])}.")
    for i in stuck:
        out.append(f"{es[i].code} could not be fitted in after it: {rep._issue(i)[1]}.")
    low, now, was = terms.limits(rep.start)[0], rep.load(rep.start), sum(c for c, e in zip(rep.credits, es) if e.term == rep.start)
    if rep.student.unassigned_credits == 0 and now < low <= was:      # with free electives planned, the term's real load is not known here
        out.append(f"{terms.label(rep.start)} drops to {now:g} {cat.cfg.unit_label}, below full-time ({low:g}).")
    return out
