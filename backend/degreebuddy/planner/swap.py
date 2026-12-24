"""Swap engine: when a planned course cannot be had (full, cancelled, a time clash), find replacements that keep the degree on track.

A replacement is proposed for the SAME term from the requirement pools and "one of these" groups the dropped course counted toward, then
checked with the real engine rather than trusted: the audit of every tracked program must be no worse, and no later course may lose a
prerequisite. A candidate that fails is reported with the reason, so the student sees why a tempting option is not offered.

Certainty is stated honestly. "sure": the audit confirms it counts the same and every requisite of the new course checks out.
"check": it counts, but something could not be fully checked (a requisite waits on a person, a heavier term), so confirm with an advisor.
Taking the course later is always offered too, with what it costs (`planner/wait.py`).
Nothing here promises a seat. Offering history only removes courses that have not run lately; it does not say a section is open."""
from __future__ import annotations
from dataclasses import dataclass, field
from degreebuddy.core.rules import CourseNode, GroupNode, NOfNode, SelectNode, walk
from degreebuddy.engine import CatalogView, Enrollment, StudentRecord, Status, audit_programs, validate_plan
from degreebuddy.engine.restrictions import WHY
from degreebuddy.engine.pool import bundles_with, match_selector
from degreebuddy.planner.generate import _person_gated
from degreebuddy.planner.wait import Wait, take_later

RANK = {Status.SATISFIED: 3, Status.PARTIAL: 2, Status.UNKNOWN: 1, Status.UNSATISFIED: 0}
MAX_BLOCKED = 10      # explanations returned for options that do not work; the best-ranked ones, not every course in the catalog
LABEL_ORDER = {"every-term": 0, "fall": 1, "spring": 1, "sometimes": 2, "rare": 3, "new": 3, None: 2, "no-recent-record": 9}


@dataclass
class Swap:
    code: str
    title: str
    credits: float
    term: int
    certainty: str                                  # sure | check
    credit_delta: float                             # new credits minus the dropped course's
    reasons: list[str] = field(default_factory=list)    # what to check, when certainty is "check"
    offering: dict | None = None                    # {"label", "text"} history for the new course, if the school has any

    def to_dict(self) -> dict:
        return {"code": self.code, "title": self.title, "credits": self.credits, "term": self.term, "certainty": self.certainty,
                "credit_delta": self.credit_delta, "reasons": self.reasons, "offering": self.offering}


@dataclass
class SwapResult:
    dropped: str
    term: int
    swaps: list[Swap] = field(default_factory=list)
    blocked: list[dict] = field(default_factory=list)    # tempting candidates that do not work: {"code", "reasons"}
    needed: bool = True                                  # False if dropping the course leaves every audit as good as before and no other course needs it
    wait: Wait | None = None                             # taking the same course later: always set, even when it is costly
    message: str = ""

    def to_dict(self) -> dict:
        return {"dropped": self.dropped, "term": self.term, "swaps": [s.to_dict() for s in self.swaps], "blocked": self.blocked, "needed": self.needed, "message": self.message,
                "wait": self.wait.to_dict() if self.wait else None}


def _copy(student: StudentRecord, enrollments: list[Enrollment]) -> StudentRecord:
    return StudentRecord(enrollments, student.profile, student.terms, student.unassigned_credits)


def _section_status(audit) -> dict[str, Status]:
    return {f"{audit.slug}: {s.name}": s.result.status for s in [*audit.sections, *audit.optional_sections]}


def _homes(audits: list, rep: str, cat: CatalogView) -> set[tuple]:
    """Where a course counts, down to the single requirement: (program, section, path to the leaf). A replacement has to count in the same
    places, so a first-year seminar can never stand in for the English composition course just because both sit in "First-Year Foundations"."""
    out: set[tuple] = set()

    def leaves(node, slug, name, path, parent=None):
        kids = node.children
        if kids:
            for i, k in enumerate(kids):
                leaves(k, slug, name, path + (i,), node)
        elif any(cat.rep(c) == rep for c in node.codes):
            if parent is not None and parent.type in ("any_of", "n_of") and path:        # "one of these courses": the group is the requirement
                out.add((slug, name, path[:-1], parent.label or parent.text[:60]))
            else:
                out.add((slug, name, path, node.label or node.text[:60]))
    for a in audits:
        # a suggested pathway the student is not completing is no reason to refuse a replacement
        for sec in [*a.sections, *(s for s in a.optional_sections if s.result.status == Status.SATISFIED)]:
            leaves(sec.result, a.slug, sec.name, ())
    return out


def _worse(base: list, new: list) -> list[str]:
    """What the new audit lost compared with the old one (empty list = no worse)."""
    lost = []
    for a, b in zip(base, new):
        if RANK[b.status] < RANK[a.status] or b.percent < a.percent - 0.05:
            before, after = _section_status(a), _section_status(b)
            names = [n.split(": ", 1)[1] for n in after if RANK[after[n]] < RANK.get(before.get(n), 3)]
            lost.append(f"{a.slug}: " + (", ".join(f"'{n}' is no longer met" for n in names) if names else f"progress drops from {a.percent:.0f}% to {b.percent:.0f}%"))
        for ca, cb in zip(a.constraints, b.constraints):
            if ca.get("status") == "satisfied" and cb.get("status") not in ("satisfied", None):
                lost.append(f"{a.slug}: {str(cb.get('text', 'a rule'))[:60]} no longer holds")
    return lost


def _group_alternatives(root, rep: str, cat: CatalogView) -> set[str]:
    """Courses named in a "one of" group (any_of, n_of) that contains the dropped course."""
    out: set[str] = set()
    for n in walk(root):
        if isinstance(n, (GroupNode, NOfNode)) and (getattr(n, "type", "") != "all_of"):
            names = [x for x in walk(n) if isinstance(x, CourseNode)]
            if any(cat.rep(c) == rep for x in names for c in [x.code, *x.aliases, *x.formerly]):
                for x in names:
                    out.update(cat.rep(c) for c in [x.code, *x.aliases, *x.formerly])
    return out


def candidates(cat: CatalogView, programs: list[str], drop_code: str, in_plan: set[str] = frozenset()) -> set[str]:
    """Courses that could stand in for `drop_code`: other members of every pool it belongs to, and the other options of every "one of" group.
    A lecture or lab that only counts as part of a bundle is suggested when the rest of the bundle is in the plan already (`in_plan`)."""
    rep = cat.rep(drop_code)
    info = cat.info(drop_code)
    out: set[str] = set()
    for slug in programs:
        p = cat.programs.get(slug)
        if p is None or p.rules is None:
            continue
        for sec in p.rules.sections:
            out |= _group_alternatives(sec.root, rep, cat)
            for n in walk(sec.root):
                if isinstance(n, SelectNode) and info is not None and (match_selector(n.pool, info, cat) or bundles_with(n.pool, drop_code, cat)):
                    out.update(cat.rep(c) for c, ci in cat.courses.items() if match_selector(n.pool, ci, cat))
                    for b in (b for f in n.pool.include for b in f.bundles):
                        missing = {cat.rep(c) for c in b} - in_plan
                        if len(missing) == 1:
                            out |= missing
    out.discard(rep)
    return out


def _offered(cat: CatalogView, code: str, term_key: str | None) -> str | None:
    """Why history rules this course out for the term, or None."""
    if not cat.offerings:
        return None
    if term_key and term_key in cat.announced_for(code):
        return None
    if term_key and term_key in cat.announced_terms:
        return "the school's published schedule for that term does not list it"
    p = cat.offering_for(code)
    if p is None or p.label is None:
        return None
    if p.label == "no-recent-record" and not cat.announced_for(code):
        return "no sections in the recent terms we checked"
    season = term_key.split("-")[1] if term_key else None
    if p.label in ("fall", "spring") and season and season != p.label:
        return f"it has only run in the {p.label}"
    return None


def find_swaps(cat: CatalogView, student: StudentRecord, programs: list[str], code: str, *, term_key: str | None = None, limit: int = 8, max_checked: int = 40) -> SwapResult:
    """Replacements for the planned course `code`. `term_key` ("2027-fall") enables the offering-history check for that term."""
    enr = next((e for e in student.enrollments if cat.rep(e.code) == cat.rep(code) and e.status == "planned"), None)
    if enr is None:
        raise ValueError(f"{code} is not a planned course in this plan")
    res = SwapResult(code, enr.term, wait=take_later(cat, student, enr, _offered))
    rest = [e for e in student.enrollments if e is not enr]
    in_plan = {cat.rep(e.code) for e in rest}
    base_audits, _ = audit_programs(cat, _copy(student, list(student.enrollments)), programs)
    without_audits, _ = audit_programs(cat, _copy(student, rest), programs)
    base_issues = {(i.kind, i.code, i.message) for i in validate_plan(cat, _copy(student, list(student.enrollments)))}
    strands = any(i.severity == "error" and (i.kind, i.code, i.message) not in base_issues for i in validate_plan(cat, _copy(student, rest)))
    if not strands and not _worse(base_audits, without_audits):
        res.needed = False
        res.message = f"{code} is not needed for any requirement you track: you can drop it without a replacement."
        return res                      # nothing to replace: offering look-alikes here would only mislead
    homes = _homes(base_audits, cat.rep(code), cat)        # where the dropped course counts: a replacement must count there too
    dropped_info, dropped_cr = cat.info(code), (cat.info(code).credits_min if cat.info(code) else 0.0)

    def rank(c: str):
        ci = cat.info(c)
        same_subject = dropped_info is not None and ci.subject == dropped_info.subject
        p = cat.offering_for(c) if cat.offerings else None
        return (LABEL_ORDER.get(p.label if p else None, 2), not same_subject, abs((ci.level or 0) - (dropped_info.level or 0) if dropped_info else 0), abs(ci.credits_min - dropped_cr), c)

    ranked = sorted((c for c in candidates(cat, programs, code, in_plan) if c not in in_plan and cat.info(c) is not None), key=rank)
    checked = 0
    skipped = 0
    for c in ranked:
        if len(res.swaps) >= limit or checked >= max_checked:
            break
        ci = cat.info(c)
        if _person_gated(cat.requisites_for(c), cat):
            why = "it can only be entered with permission or placement"
        elif ci.restriction:
            why = "it " + WHY[ci.restriction[0]]
        else:
            why = _offered(cat, c, term_key)
        if why:
            skipped += 1
            if len(res.blocked) < MAX_BLOCKED:
                res.blocked.append({"code": ci.code, "reasons": [why]})
            continue
        checked += 1
        trial = rest + [Enrollment(ci.code, enr.term, "planned")]
        new_audits, _ = audit_programs(cat, _copy(student, trial), programs)
        lost = _worse(base_audits, new_audits)
        gone = homes - _homes(new_audits, cat.rep(c), cat)
        lost += [f"{slug}: it would not count toward {(label or name)!r}, where {code} counts" for slug, name, _, label in sorted(gone, key=str)]
        issues = validate_plan(cat, _copy(student, trial))
        fresh = [i for i in issues if (i.kind, i.code, i.message) not in base_issues]
        errors = [i for i in fresh if i.severity == "error"]
        if lost or errors:
            if len(res.blocked) < MAX_BLOCKED:
                res.blocked.append({"code": ci.code, "reasons": lost + [i.message for i in errors]})
            continue
        reasons = [i.message for i in fresh if i.severity == "warning"] + [i.message for i in fresh if i.kind == "requisite_unknown" and i.severity != "warning"]
        p = cat.offering_for(c) if cat.offerings else None
        from degreebuddy.offerings import describe
        res.swaps.append(Swap(ci.code, ci.title, ci.credits_min, enr.term, "check" if reasons else "sure", ci.credits_min - dropped_cr, reasons,
                              {"label": p.label, "text": describe(p)} if p and p.label else None))
    res.swaps.sort(key=lambda s: (s.certainty != "sure", rank(cat.rep(s.code))))
    res.swaps = res.swaps[:limit]
    if not res.swaps and res.needed:
        res.message = f"Nothing we found can replace {code} without leaving a requirement or prerequisite unmet. You can take it later, or ask your advisor about a substitution."
    return res


def flexibility(cat: CatalogView, student: StudentRecord, programs: list[str], term: int, *, term_key: str | None = None) -> list[dict]:
    """"What if I don't get in?" for every planned course in a term. The label is the cost of taking the course later (ROADMAP section 6):
       critical  graduation slips
       watch     graduation holds, but other courses have to move
       flexible  neither, or nothing in the plan needs the course
    Replacements do not change the label; up to three come with it, and `wait` says what moves and where."""
    out = []
    for e in student.enrollments:
        if e.term != term or e.status != "planned":
            continue
        try:
            res = find_swaps(cat, student, programs, e.code, term_key=term_key, limit=3, max_checked=12)
        except ValueError:
            continue
        sure = sum(s.certainty == "sure" for s in res.swaps)
        label = res.wait.label if res.needed else "flexible"
        out.append({"code": e.code, "label": label, "needed": res.needed, "sure": sure, "options": len(res.swaps), "swaps": [s.to_dict() for s in res.swaps],
                    "wait": res.wait.to_dict()})
    return out
