"""Stateless audit / plan-validation routes. The student's record arrives in the request body and is never stored or logged
(accounts and saved plans come later). Only PUBLISHED editions are served."""
from __future__ import annotations
import os
from degreebuddy.core.env import env
import re
import threading
import time
from datetime import date
from collections import OrderedDict
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session
from degreebuddy.core.rules import Filter, Selector
from degreebuddy.core.terms import Calendar
from degreebuddy.db.models import CatalogEdition
from degreebuddy.engine.pool import bundles_with, match_selector
from degreebuddy.engine import (CatalogView, EngineConfig, Enrollment, StudentProfile, StudentRecord, audit_programs, check_requisites, validate_plan)
from degreebuddy.engine.audit import for_student
from degreebuddy.engine.student import Override, TermInfo
from degreebuddy.schools import get_school


def engine_config(school) -> EngineConfig:
    """The school's stored settings, plus the corrections to rule text from its pack, which ship with the code."""
    try:
        pack = get_school(school.slug)
        extra = {"renamed_subjects": pack.engine.get("renamed_subjects", {}), "rule_fixes": pack.rule_fixes, "section_only_attributes": pack.section_only_attributes}
    except KeyError:                 # a school that is only in the database (tests)
        extra = {"renamed_subjects": {}, "rule_fixes": {}, "section_only_attributes": {}}
    return EngineConfig.from_dict({**(school.config.get("engine") or {}), **extra})


CODE = re.compile(r"^[A-Z&]{1,10} \d{2,4}[A-Z]{0,3}$")


class SubstituteIn(BaseModel):
    model_config = {"extra": "forbid"}
    need: str                      # the course the rule names
    taken: str | None = None       # the course the student took instead (None: the department accepted something else)

    @field_validator("need", "taken")
    @classmethod
    def _code(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = re.sub(r"\s+", " ", v.strip().upper())
        if not CODE.match(v):
            raise ValueError(f"bad course code {v!r}")
        return v


class OverrideIn(BaseModel):
    """What the student says about this course's requisites (their own claim, not verified)."""
    model_config = {"extra": "forbid"}
    confirmed: list[str] = Field(default_factory=list, max_length=10)
    substitutes: list[SubstituteIn] = Field(default_factory=list, max_length=10)
    dismissed: bool = False
    note: str | None = Field(default=None, max_length=300)

    @field_validator("confirmed")
    @classmethod
    def _conf(cls, v: list[str]) -> list[str]:
        if any(len(x) > 300 for x in v):
            raise ValueError("confirmed text too long")
        return v

    def to_engine(self) -> Override:
        return Override(tuple(self.confirmed), tuple((x.need, x.taken) for x in self.substitutes), self.dismissed, self.note)


class EnrollmentIn(BaseModel):
    model_config = {"extra": "forbid"}
    code: str
    term: int = Field(ge=-1, le=40)                       # -1 = before college (transfer / AP / placement)
    status: Literal["completed", "in_progress", "planned"] = "planned"
    grade: str | None = Field(default=None, max_length=3)
    credits: float | None = Field(default=None, ge=0, le=30)
    source: Literal["resident", "transfer", "ap", "by_exam", "other"] = "resident"
    override: OverrideIn | None = None
    grade_floor: str | None = Field(default=None, max_length=3)

    @field_validator("code")
    @classmethod
    def _code(cls, v: str) -> str:
        v = re.sub(r"\s+", " ", v.strip().upper())
        if not CODE.match(v):
            raise ValueError(f"bad course code {v!r}")
        return v


class ProfileIn(BaseModel):
    model_config = {"extra": "forbid"}
    gpa: float | None = Field(default=None, ge=0, le=4.5)
    standing: str | None = Field(default=None, max_length=40)
    programs: list[str] = Field(default_factory=list, max_length=10)
    degree_type: str | None = Field(default=None, max_length=20)
    cohort: str | None = Field(default=None, pattern=r"^\d{4}-(spring|summer|fall|winter)$")
    graduation_term: str | None = Field(default=None, pattern=r"^\d{4}-(spring|summer|fall|winter)$")
    waivers: list[str] = Field(default_factory=list, max_length=50)
    assertions: list[str] = Field(default_factory=list, max_length=50)


class StudentIn(BaseModel):
    model_config = {"extra": "forbid"}
    enrollments: list[EnrollmentIn] = Field(default_factory=list, max_length=400)
    profile: ProfileIn = Field(default_factory=ProfileIn)
    unassigned_credits: float = Field(default=0, ge=0, le=300)   # planned credits not tied to a course yet (free-elective placeholders)

    def to_record(self, cfg: EngineConfig | None = None) -> StudentRecord:
        """Build the engine's record. With a cohort and the school's term pattern, every term gets its label, kind and credit limits."""
        p = self.profile
        prof = StudentProfile(p.gpa, p.standing, set(p.programs), p.degree_type, p.cohort, p.graduation_term, set(p.waivers), set(p.assertions))
        terms: dict[int, TermInfo] = {}
        cal = Calendar.from_cohort((cfg or EngineConfig()).terms, p.cohort)
        if cal:
            for i in range(41):
                sl = cal.slot(i)
                terms[i] = TermInfo(sl.label, sl.spec.kind, sl.spec.credit_min, sl.spec.credit_max)
        return StudentRecord([Enrollment(e.code, e.term, e.status, e.grade, e.credits, e.source, e.override.to_engine() if e.override else None, e.grade_floor) for e in self.enrollments], prof, terms, self.unassigned_credits)


class AuditIn(BaseModel):
    model_config = {"extra": "forbid"}
    student: StudentIn
    programs: list[str] = Field(min_length=1, max_length=8)
    assume_planned: bool = True


class LinksIn(BaseModel):
    model_config = {"extra": "forbid"}
    codes: list[str] = Field(max_length=400)

    _codes = field_validator("codes")(lambda cls, v: list(dict.fromkeys(EnrollmentIn._code(c) for c in v)))


class PlanIn(BaseModel):
    model_config = {"extra": "forbid"}
    student: StudentIn
    include_completed: bool = False


class PlanOptionsIn(BaseModel):
    model_config = {"extra": "forbid"}
    regular_terms: int = Field(default=8, ge=1, le=20)
    summers: Literal["no", "avoid", "use"] = "avoid"
    load: Literal["light", "balanced", "fast"] = "balanced"
    lock_planned: bool = True
    move: list[Annotated[str, Field(max_length=20)]] = Field(default_factory=list, max_length=60)
    max_credits: float | None = Field(default=None, ge=1, le=24)
    light_seasons: list[Literal["fall", "spring", "winter"]] = Field(default_factory=list, max_length=3)
    time_limit_s: float = Field(default=15.0, ge=1, le=30)
    use_offerings: bool = True


class GenerateIn(BaseModel):
    model_config = {"extra": "forbid"}
    student: StudentIn
    programs: list[str] = Field(min_length=1, max_length=8)
    options: PlanOptionsIn = Field(default_factory=PlanOptionsIn)


class SwapIn(BaseModel):
    model_config = {"extra": "forbid"}
    student: StudentIn
    programs: list[str] = Field(min_length=1, max_length=12)
    code: str = Field(max_length=24)


class FlexIn(BaseModel):
    model_config = {"extra": "forbid"}
    student: StudentIn
    programs: list[str] = Field(min_length=1, max_length=12)
    term: int = Field(ge=0, le=40)


class RequisiteIn(BaseModel):
    model_config = {"extra": "forbid"}
    student: StudentIn
    code: str
    term: int = Field(ge=0, le=40)


def servable(ed: CatalogEdition) -> bool:
    """Published editions only, unless the DEV-ONLY switch DEGREEBUDDY_ALLOW_DRAFT=1 is set (never set it in production)."""
    return ed.status == "published" or env("DEGREEBUDDY_ALLOW_DRAFT") == "1"


class PoolIn(BaseModel):
    """A pool as the audit reports it (`needs.pool` / `needs.exclude`), plus optional text search and codes to hide."""
    model_config = {"extra": "forbid"}
    include: list[Filter] = Field(min_length=1, max_length=12)
    exclude: list[Filter] = Field(default_factory=list, max_length=12)
    q: str | None = Field(default=None, max_length=80)
    hide_codes: list[str] = Field(default_factory=list, max_length=400)
    limit: int = Field(default=30, ge=1, le=100)


class CatalogCache:
    """A built CatalogView is expensive (about a second of database reading), so views are reused. Small LRU keeps memory bounded.
    The catalog never changes once published, but offering history is loaded while the server runs, so a view older than `ttl`
    seconds is rebuilt: the student who asks meanwhile gets the old view at once and the rebuild happens in the background.
    Only the very first build for an edition makes anyone wait, and concurrent first requests share one build instead of each doing their own."""
    def __init__(self, size: int = 4, ttl: float = 600.0):
        self.size, self.ttl, self._d = size, ttl, OrderedDict()
        self._guard = threading.Lock()
        self._building: dict[int, threading.Lock] = {}      # one lock per edition: the first build runs once
        self._refreshing: set[int] = set()

    def _build(self, s: Session, edition_id: int) -> CatalogView:
        ed = s.get(CatalogEdition, edition_id)
        if ed is None or not servable(ed):
            raise HTTPException(404, "edition not found")
        view = CatalogView.from_db(s, edition_id, engine_config(ed.school))
        with self._guard:
            self._d[edition_id] = (time.monotonic(), view)
            self._d.move_to_end(edition_id)
            while len(self._d) > self.size:
                self._d.popitem(last=False)
        return view

    def _refresh(self, bind, edition_id: int) -> None:
        try:
            with Session(bind) as s2:
                self._build(s2, edition_id)
        except Exception:  # noqa: BLE001  a failed refresh keeps serving the old view and tries again on the next request
            pass
        finally:
            with self._guard:
                self._refreshing.discard(edition_id)

    def set_trust(self, edition_id: int, slug: str, trust: str) -> None:
        """A reviewer's verdict shows at once instead of at the next rebuild."""
        with self._guard:
            hit = self._d.get(edition_id)
            if hit is not None and slug in hit[1].programs:
                hit[1].programs[slug].trust = trust

    def get(self, s: Session, edition_id: int) -> CatalogView:
        with self._guard:
            hit = self._d.get(edition_id)
            if hit is not None:
                self._d.move_to_end(edition_id)
                if time.monotonic() - hit[0] >= self.ttl and edition_id not in self._refreshing:
                    self._refreshing.add(edition_id)
                    threading.Thread(target=self._refresh, args=(s.get_bind(), edition_id), daemon=True, name=f"refresh-catalog-{edition_id}").start()
                return hit[1]
            lock = self._building.setdefault(edition_id, threading.Lock())
        with lock:
            with self._guard:
                hit = self._d.get(edition_id)
            return hit[1] if hit is not None else self._build(s, edition_id)


_SWAP_SLOTS = threading.BoundedSemaphore(int(env("DEGREEBUDDY_MAX_SWAPS", "4")))   # swaps re-audit dozens of candidates: bounded too
_GEN_SLOTS = threading.BoundedSemaphore(int(env("DEGREEBUDDY_MAX_PLANNERS", "2")))   # the solver is CPU-heavy: bound concurrency


def build_router(db, cache: CatalogCache) -> APIRouter:
    r = APIRouter(prefix="/editions/{edition_id}")

    @r.get("/calendar")
    def calendar(edition_id: int, cohort: str = Query(pattern=r"^\d{4}-[a-z]+$"), count: int = Query(41, ge=1, le=41), s: Session = Depends(db)):
        """The school's term sequence for a student entering in `cohort` ("2026-spring"). Ordinal 0 is the entry term."""
        cat = cache.get(s, edition_id)
        cal = Calendar.from_cohort(cat.cfg.terms, cohort)
        if cal is None:
            raise HTTPException(422, f"this school's terms are {[t.name for t in cat.cfg.terms]}")
        return {"slots": [{**x.to_dict(), "open": x.open_on(date.today())} for x in cal.slots(count)], **cat.cfg.public()}

    @r.post("/audit")
    def audit(edition_id: int, body: AuditIn, s: Session = Depends(db)):
        cat = cache.get(s, edition_id)
        missing = [p for p in body.programs if p not in cat.programs]
        if missing:
            raise HTTPException(404, f"unknown program(s): {', '.join(missing)}")
        record = body.student.to_record(cat.cfg)
        audits, no_credit = audit_programs(cat, _copy(record), body.programs, assume_planned=body.assume_planned)
        return {"audits": [for_student(cat, a.to_dict()) for a in audits], "no_credit": no_credit}     # no_credit: courses over a limit that no tracked program uses

    @r.post("/plan/validate")
    def plan(edition_id: int, body: PlanIn, s: Session = Depends(db)):
        cat = cache.get(s, edition_id)
        issues = [i.to_dict() for i in validate_plan(cat, body.student.to_record(cat.cfg), include_completed=body.include_completed)]
        return {"ok": not any(i["severity"] == "error" for i in issues), "issues": issues}

    @r.post("/plan/links")
    def links(edition_id: int, body: LinksIn, s: Session = Depends(db)):
        """Which of these courses each one names in its prerequisites: the lines of the plan map. The page compares terms itself, so moving a
        course needs no new request."""
        from degreebuddy.planner.registration import plan_links
        return {"needs": plan_links(cache.get(s, edition_id), body.codes)}

    @r.post("/plan/generate")
    def generate(edition_id: int, body: GenerateIn, s: Session = Depends(db)):
        """Propose a plan with the solver, then verify it with the rules engine. The student's own placed courses are kept
        (unless lock_planned is false). Nothing is saved."""
        try:
            from degreebuddy.planner import PlanOptions, generate_plan
        except ImportError:
            raise HTTPException(501, "the auto-planner is not installed on this server (needs ortools)")
        cat = cache.get(s, edition_id)
        missing = [p for p in body.programs if p not in cat.programs]
        if missing:
            raise HTTPException(404, f"unknown program(s): {', '.join(missing)}")
        unsure = [cat.programs[p].name for p in body.programs if cat.programs[p].trust == "low"]
        if unsure:
            raise HTTPException(422, f"Auto-plan is not available for {', '.join(unsure)}: its requirements have not been read reliably enough to plan from. Follow the official catalog page and your advisor.")
        if not body.student.profile.cohort:
            raise HTTPException(422, "profile.cohort (entry term, e.g. '2026-fall') is required to plan")
        if not _GEN_SLOTS.acquire(blocking=False):
            raise HTTPException(429, "the planner is busy; try again in a moment")
        try:
            o = body.options
            res = generate_plan(cat, body.student.to_record(cat.cfg), body.programs,
                                PlanOptions(regular_terms=o.regular_terms, summers=o.summers, load=o.load, lock_planned=o.lock_planned, move=tuple(o.move), max_credits=o.max_credits, light_seasons=tuple(o.light_seasons), time_limit_s=o.time_limit_s, use_offerings=o.use_offerings, today=date.today()))
        except ValueError as e:
            raise HTTPException(422, str(e))
        finally:
            _GEN_SLOTS.release()
        out = res.to_dict()
        return {**out, "audits": [for_student(cat, a) for a in out["audits"]]}

    def _term_key(cat, record, term: int) -> str | None:
        cal = Calendar.from_cohort(cat.cfg.terms, record.profile.cohort)
        return cal.slot(term).key if cal is not None and term >= 0 else None

    def _swap_inputs(cat, body):
        missing = [p for p in body.programs if p not in cat.programs]
        if missing:
            raise HTTPException(404, f"unknown program(s): {', '.join(missing)}")
        return body.student.to_record(cat.cfg)

    @r.post("/plan/swaps")
    def swaps(edition_id: int, body: SwapIn, s: Session = Depends(db)):
        """Replacements for one planned course (it is full, cancelled, clashes). Each is checked with the audit and the prerequisites; nothing is saved."""
        from degreebuddy.planner.swap import find_swaps
        cat = cache.get(s, edition_id)
        record = _swap_inputs(cat, body)
        code = re.sub(r"\s+", " ", body.code.strip().upper())
        enr = next((e for e in record.enrollments if cat.rep(e.code) == cat.rep(code) and e.status == "planned"), None)
        if enr is None:
            raise HTTPException(404, "that course is not a planned course in this plan")
        if not _SWAP_SLOTS.acquire(blocking=False):
            raise HTTPException(429, "busy; try again in a moment")
        try:
            return find_swaps(cat, record, body.programs, code, term_key=_term_key(cat, record, enr.term)).to_dict()
        finally:
            _SWAP_SLOTS.release()

    @r.post("/plan/flexibility")
    def flexibility(edition_id: int, body: FlexIn, s: Session = Depends(db)):
        """"What if I don't get in?" for every planned course of one term: flexible, watch or critical, with the replacements behind each label."""
        from degreebuddy.planner.swap import flexibility as flex
        cat = cache.get(s, edition_id)
        record = _swap_inputs(cat, body)
        if not _SWAP_SLOTS.acquire(blocking=False):
            raise HTTPException(429, "busy; try again in a moment")
        try:
            return {"term": body.term, "courses": flex(cat, record, body.programs, body.term, term_key=_term_key(cat, record, body.term))}
        finally:
            _SWAP_SLOTS.release()

    @r.post("/requisites/check")
    def requisites(edition_id: int, body: RequisiteIn, s: Session = Depends(db)):
        cat = cache.get(s, edition_id)
        code = re.sub(r"\s+", " ", body.code.strip().upper())
        if cat.info(code) is None:
            raise HTTPException(404, "course not found")
        return check_requisites(cat, body.student.to_record(cat.cfg), code, body.term).to_dict()

    @r.post("/pool/courses")
    def pool_courses(edition_id: int, body: PoolIn, s: Session = Depends(db)):
        """Courses that belong to a requirement pool, so the UI can offer 'fill this requirement'. Filters that depend on the
        student (`when`) are treated as applying. Pools defined only by free text / approval match nothing and say so."""
        from degreebuddy.engine.pool import filter_is_unmatchable
        cat = cache.get(s, edition_id)
        sel = Selector(include=body.include, exclude=body.exclude)
        unmatchable = [f for f in body.include if filter_is_unmatchable(f, cat)]
        hide = {cat.rep(c) for c in body.hide_codes}
        q = (body.q or "").strip().lower()
        out = []
        for code in sorted(cat.courses):
            info = cat.courses[code]
            alone = match_selector(sel, info, cat)
            packs = [] if alone else bundles_with(sel, code, cat)
            if cat.rep(code) in hide or not (alone or packs):
                continue
            if q and q not in code.lower() and q not in info.title.lower():
                continue
            out.append({"code": code, "title": info.title, "credits": [info.credits_min, info.credits_max],
                        **({"take_with": sorted({c for b in packs for c in b if cat.rep(c) != cat.rep(code)})} if packs else {})})      # a lecture or lab that counts only with its partner
            if len(out) >= body.limit:
                break
        return {"items": out, "truncated": len(out) >= body.limit,
                "unmatchable": [f.description or "approved courses" for f in unmatchable]}

    return r


def _copy(rec: StudentRecord) -> StudentRecord:
    p = rec.profile
    return StudentRecord(list(rec.enrollments), StudentProfile(p.gpa, p.standing, set(p.programs), p.degree_type, p.cohort, p.graduation_term, set(p.waivers), set(p.assertions)), dict(rec.terms), rec.unassigned_credits)
