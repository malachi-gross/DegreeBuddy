"""In-memory, read-only view of one catalog edition. The engine is pure functions over this; no DB in the hot path."""
from __future__ import annotations
import re
from dataclasses import dataclass, field, replace
from degreebuddy.core.fixes import apply_fixes
from degreebuddy.core.rules import ProgramRequirements, Requisites
from degreebuddy.engine.config import EngineConfig
from degreebuddy.engine.restrictions import repeat_limit, restriction

_NUM = re.compile(r"^(\d+)([A-Za-z]*)$")


@dataclass
class CourseInfo:
    code: str
    subject: str
    number: str
    title: str = ""
    credits_min: float = 3.0
    credits_max: float = 3.0
    attributes: dict = field(default_factory=dict)
    repeatable: bool = False
    subjects: set[str] = field(default_factory=set)       # own subject + subjects of cross-listed equivalents
    level: int | None = None
    suffix: str = ""
    requisites_text: str = ""
    restriction: tuple[str, str] | None = None            # (kind, catalog wording) when a student cannot simply enroll: see engine/restrictions.py
    repeat_limit: int | None = None                       # most times a repeatable course can count; None = no stated limit


def trust_level(status: str | None, confidence: str | None) -> str:
    """How far a program's machine-read rules can be relied on: "reviewed" (a person approved them), "low" (nobody has, and the
    parser itself was unsure: no completion percentage, no Auto-plan) or "unreviewed" (everything else)."""
    if status == "approved":
        return "reviewed"
    return "low" if confidence == "low" else "unreviewed"


@dataclass
class ProgramInfo:
    slug: str
    name: str
    kind: str | None
    rules: ProgramRequirements | None
    trust: str = "unreviewed"             # see trust_level


def _with_renamed_subjects(p: ProgramInfo, renamed: dict[str, tuple[str, ...]]) -> ProgramInfo:
    """The program with every pool that names a retired subject naming its replacements instead."""
    if p.rules is None or not renamed:
        return p
    changed = False

    def walk(n):
        nonlocal changed
        if isinstance(n, list):
            return [walk(x) for x in n]
        if not isinstance(n, dict):
            return n
        out = {k: walk(v) for k, v in n.items()}
        if any(s in renamed for s in out.get("subjects") or ()):
            changed = True
            out["subjects"] = list(dict.fromkeys(new for s in out["subjects"] for new in renamed.get(s, (s,))))
        return out

    data = walk(p.rules.model_dump())
    return replace(p, rules=ProgramRequirements.model_validate(data)) if changed else p


class CatalogView:
    def __init__(self, courses: dict[str, CourseInfo], requisites: dict[str, Requisites], programs: dict[str, ProgramInfo],
                 links: list[tuple[str, str]] = (), cfg: EngineConfig | None = None):
        self.cfg = cfg or EngineConfig()
        self.label = ""                  # the catalog year this view was built from ("2025-26"), for messages
        self.offerings: dict = {}        # course code -> OfferingPattern (history of which terms it ran); empty when the school has no schedule data
        self.announced: dict[str, set[str]] = {}   # course code -> coming terms whose published schedule lists it
        self.announced_terms: set[str] = set()     # coming terms whose schedule is published (a course missing from one is not offered then)
        in_catalog = {ci.subject for ci in courses.values()}      # an older edition that still has the subject keeps its rules as written
        renamed = {old: new for old, new in self.cfg.renamed_subjects.items() if old not in in_catalog}
        self.courses, self.requisites, self.programs = courses, requisites, {k: _with_renamed_subjects(p, renamed) for k, p in programs.items()}
        self._parent: dict[str, str] = {}
        for a, b in links:
            self._union(a, b)
        if self.cfg.honors_suffix:
            suf = self.cfg.honors_suffix
            for code in set(courses) | set(self._parent):
                if code.endswith(suf):
                    self._union(code, code[:-len(suf)])
        self._classes: dict[str, set[str]] = {}
        for code in set(self._parent) | set(courses):
            self._classes.setdefault(self._find(code), set()).add(code)
        # attribute namespaces the catalog actually supplies; a rule naming any other namespace cannot be evaluated
        self.attr_namespaces = {ns for ci in courses.values() for ns, v in ci.attributes.items() if v}
        for ci in courses.values():
            m = _NUM.match(ci.number)
            ci.level, ci.suffix = (int(m.group(1)), m.group(2)) if m else (None, "")
            ci.subjects = {ci.subject} | {c.split()[0] for c in self.eq(ci.code)}

    # union-find over same-course codes (cross-listings, retired codes, honors variants)
    def _find(self, x: str) -> str:
        self._parent.setdefault(x, x)
        while self._parent[x] != x:
            self._parent[x] = self._parent[self._parent[x]]
            x = self._parent[x]
        return x

    def _union(self, a: str, b: str):
        ra, rb = self._find(a), self._find(b)
        if ra != rb:
            self._parent[max(ra, rb)] = min(ra, rb)

    def code_union(self, codes: tuple[str, ...]) -> frozenset[str]:
        """Every code that denotes any course in `codes`, cached: a requirement can list hundreds of codes and is tested against every course."""
        cache = self.__dict__.setdefault("_code_unions", {})
        hit = cache.get(codes)
        if hit is None:
            hit = cache[codes] = frozenset().union(*(self.eq(c) for c in codes))
        return hit

    def eq(self, code: str) -> frozenset[str]:
        """Every code that denotes the same course (always includes `code`)."""
        if code not in self._parent and code not in self.courses:
            suf = self.cfg.honors_suffix
            if suf and code.endswith(suf):
                return frozenset({code, code[:-len(suf)]}) | self.eq(code[:-len(suf)])
            return frozenset({code} | ({code + suf} if suf else set()))
        return frozenset(self._classes.get(self._find(code), {code}))

    def rep(self, code: str) -> str:
        return min(self.eq(code))

    def info(self, code: str) -> CourseInfo | None:
        if code in self.courses:
            return self.courses[code]
        for c in sorted(self.eq(code)):
            if c in self.courses:
                return self.courses[c]
        return None

    def requisites_for(self, code: str) -> Requisites | None:
        if code in self.requisites:
            return self.requisites[code]
        for c in sorted(self.eq(code)):
            if c in self.requisites:
                return self.requisites[c]
        return None

    @classmethod
    def from_db(cls, session, edition_id: int, cfg: EngineConfig | None = None) -> "CatalogView":
        from sqlalchemy.orm import joinedload, selectinload
        from degreebuddy.db.models import CatalogEdition, Course, CourseAlias, Program
        courses, reqs, links = {}, {}, []
        # Eager-load relations: one query per table instead of one per row (a hosted DB is a network hop away).
        for c in session.query(Course).filter_by(edition_id=edition_id).options(selectinload(Course.requisite_rule)):
            courses[c.code] = CourseInfo(code=c.code, subject=c.subject, number=c.number, title=c.title, credits_min=c.credits_min, credits_max=c.credits_max,
                                         attributes=c.attributes or {}, repeatable=bool(c.repeat_rules and "repeated" in c.repeat_rules.lower()), requisites_text=c.requisites_text,
                                         restriction=restriction(c.description), repeat_limit=repeat_limit(c.repeat_rules, c.credits_min))
            if c.requisite_rule and c.requisite_rule.status != "rejected":
                reqs[c.code] = Requisites.model_validate(c.requisite_rule.rules)
        for a in session.query(CourseAlias).filter_by(edition_id=edition_id).options(joinedload(CourseAlias.course)):
            links.append((a.course.code, a.code))
        ed = session.get(CatalogEdition, edition_id)
        fixes = ((cfg.rule_fixes if cfg else {}) or {}).get(ed.label if ed else "", {})
        programs = {}
        for p in session.query(Program).filter_by(edition_id=edition_id).options(selectinload(Program.rule)):
            rules = ProgramRequirements.model_validate(apply_fixes(p.slug, p.rule.rules, fixes)) if p.rule and p.rule.status != "rejected" else None
            programs[p.slug] = ProgramInfo(p.slug, p.name, p.kind, rules, trust_level(p.rule and p.rule.status, p.rule and p.rule.confidence))
        view = cls(courses, reqs, programs, links, cfg)
        view.label = ed.label if ed else ""
        if ed is not None:
            from degreebuddy.db.models import Term
            from degreebuddy.offerings.store import announced_terms, load_patterns
            view.offerings = load_patterns(session, ed.school_id)
            view.announced = announced_terms(session, ed.school_id)
            view.announced_terms = {t.code for t in session.query(Term).filter_by(school_id=ed.school_id, kind="announced", complete=True)}
        return view

    def offering_for(self, code: str):
        """The offering history of exactly this code, or None. Deliberately NOT merged across catalog "same as" links: a student who searches the
        schedule for COMP 487 finds nothing when only its catalog twin runs, so the plan must not promise it. Real cross-listings are already counted,
        because a section lists the codes it is taught under (offerings/store.py)."""
        return self.offerings.get(code)

    def announced_for(self, code: str) -> set[str]:
        return set(self.announced.get(code, ()))          # exact code, like offering_for
