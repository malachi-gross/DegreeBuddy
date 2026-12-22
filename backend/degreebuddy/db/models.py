"""Catalog database schema (multi-school, versioned by catalog edition).

Everything catalog-shaped hangs off a CatalogEdition (school + year). Nothing here is
school-specific: school quirks live in `School.config` (JSON) and in namespaced
attributes inside `Course.attributes` / rule JSON ("unc.gen_ed:FC-PAST").

Accounts and saved plans live at the bottom; plans reference course CODES, not row ids,
so a plan survives catalog re-ingestion.
"""
from __future__ import annotations
from datetime import datetime, timezone
from sqlalchemy import (JSON, DateTime, Float, ForeignKey, Index, Integer, LargeBinary, String, Text,
                        UniqueConstraint)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

JsonType = JSON().with_variant(JSONB(), "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class School(Base):
    __tablename__ = "school"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    config: Mapped[dict] = mapped_column(JsonType, default=dict)  # school registry snapshot (theme, vocab, evaluators)
    editions: Mapped[list["CatalogEdition"]] = relationship(back_populates="school")


class CrawlRun(Base):
    __tablename__ = "crawl_run"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="running")  # running|ok|failed
    stats: Mapped[dict] = mapped_column(JsonType, default=dict)


class RawPage(Base):
    """Untouched snapshot of a fetched page. Re-parsing never needs the network."""
    __tablename__ = "raw_page"
    id: Mapped[int] = mapped_column(primary_key=True)
    crawl_run_id: Mapped[int] = mapped_column(ForeignKey("crawl_run.id", ondelete="CASCADE"))
    url: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(20))  # course|program|extra
    status_code: Mapped[int] = mapped_column(Integer)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    content_hash: Mapped[str] = mapped_column(String(64))
    body_gz: Mapped[bytes] = mapped_column(LargeBinary)
    __table_args__ = (UniqueConstraint("crawl_run_id", "url"),)


class CatalogEdition(Base):
    __tablename__ = "catalog_edition"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    label: Mapped[str] = mapped_column(String(20))               # "2026-27"
    status: Mapped[str] = mapped_column(String(12), default="draft")  # draft|published|archived
    crawl_run_id: Mapped[int | None] = mapped_column(ForeignKey("crawl_run.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    school: Mapped[School] = relationship(back_populates="editions")
    __table_args__ = (UniqueConstraint("school_id", "label"),)


class Course(Base):
    __tablename__ = "course"
    id: Mapped[int] = mapped_column(primary_key=True)
    edition_id: Mapped[int] = mapped_column(ForeignKey("catalog_edition.id", ondelete="CASCADE"))
    code: Mapped[str] = mapped_column(String(20))                 # "COMP 110"
    subject: Mapped[str] = mapped_column(String(10))
    number: Mapped[str] = mapped_column(String(10))
    title: Mapped[str] = mapped_column(Text)
    credits_min: Mapped[float] = mapped_column(Float)
    credits_max: Mapped[float] = mapped_column(Float)
    description: Mapped[str] = mapped_column(Text, default="")
    grading: Mapped[str | None] = mapped_column(String(80))
    repeat_rules: Mapped[str | None] = mapped_column(Text)
    requisites_text: Mapped[str] = mapped_column(Text, default="")
    attributes: Mapped[dict] = mapped_column(JsonType, default=dict)  # school-namespaced: {"unc.gen_ed": ["FC-PAST"]}
    source_url: Mapped[str] = mapped_column(Text, default="")
    content_hash: Mapped[str] = mapped_column(String(64))
    requisite_rule: Mapped["RequisiteRule | None"] = relationship(back_populates="course", uselist=False, cascade="all, delete-orphan")
    aliases: Mapped[list["CourseAlias"]] = relationship(back_populates="course", cascade="all, delete-orphan")
    __table_args__ = (UniqueConstraint("edition_id", "code"), Index("ix_course_edition_subject", "edition_id", "subject"))


class CourseAlias(Base):
    """Other codes that denote the same course: cross-listings, retired codes."""
    __tablename__ = "course_alias"
    id: Mapped[int] = mapped_column(primary_key=True)
    edition_id: Mapped[int] = mapped_column(ForeignKey("catalog_edition.id", ondelete="CASCADE"))
    course_id: Mapped[int] = mapped_column(ForeignKey("course.id", ondelete="CASCADE"))
    code: Mapped[str] = mapped_column(String(20))
    kind: Mapped[str] = mapped_column(String(12))  # same_as|formerly
    course: Mapped[Course] = relationship(back_populates="aliases")
    __table_args__ = (UniqueConstraint("edition_id", "course_id", "code", "kind"), Index("ix_alias_edition_code", "edition_id", "code"))


class RequisiteRule(Base):
    __tablename__ = "requisite_rule"
    id: Mapped[int] = mapped_column(primary_key=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("course.id", ondelete="CASCADE"), unique=True)
    rules: Mapped[dict] = mapped_column(JsonType)                # core.rules.Requisites as JSON
    confidence: Mapped[str] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(14), default="auto")  # auto|needs_review|approved|rejected
    parser: Mapped[str] = mapped_column(String(80))
    input_hash: Mapped[str] = mapped_column(String(64))
    reviewed_by: Mapped[str | None] = mapped_column(String(120))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    course: Mapped[Course] = relationship(back_populates="requisite_rule")


class Program(Base):
    __tablename__ = "program"
    id: Mapped[int] = mapped_column(primary_key=True)
    edition_id: Mapped[int] = mapped_column(ForeignKey("catalog_edition.id", ondelete="CASCADE"))
    slug: Mapped[str] = mapped_column(String(160))
    name: Mapped[str] = mapped_column(Text)
    kind: Mapped[str | None] = mapped_column(String(20))         # major|minor|certificate|gen_ed|other (school vocab mapped by adapter)
    url: Mapped[str] = mapped_column(Text, default="")
    blocks: Mapped[list] = mapped_column(JsonType, default=list)  # uninterpreted ordered page content (the parser input)
    sample_plan: Mapped[list] = mapped_column(JsonType, default=list)
    content_hash: Mapped[str] = mapped_column(String(64))
    rule: Mapped["ProgramRule | None"] = relationship(back_populates="program", uselist=False, cascade="all, delete-orphan")
    __table_args__ = (UniqueConstraint("edition_id", "slug"),)


class ProgramRule(Base):
    __tablename__ = "program_rule"
    id: Mapped[int] = mapped_column(primary_key=True)
    program_id: Mapped[int] = mapped_column(ForeignKey("program.id", ondelete="CASCADE"), unique=True)
    rules: Mapped[dict] = mapped_column(JsonType)                # core.rules.ProgramRequirements as JSON
    confidence: Mapped[str] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(14), default="auto")
    parser: Mapped[str] = mapped_column(String(80))
    input_hash: Mapped[str] = mapped_column(String(64))
    reviewed_by: Mapped[str | None] = mapped_column(String(120))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    program: Mapped[Program] = relationship(back_populates="rule")


class ParseCache(Base):
    """LLM output cache: same input + same parser version never pays twice."""
    __tablename__ = "parse_cache"
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(12))                # requisite|program
    input_hash: Mapped[str] = mapped_column(String(64))
    parser: Mapped[str] = mapped_column(String(80))
    output: Mapped[dict] = mapped_column(JsonType)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    __table_args__ = (UniqueConstraint("kind", "input_hash", "parser"),)


class ReviewItem(Base):
    """Human review queue. One row per (entity, reason); idempotent across re-runs."""
    __tablename__ = "review_item"
    id: Mapped[int] = mapped_column(primary_key=True)
    edition_id: Mapped[int] = mapped_column(ForeignKey("catalog_edition.id", ondelete="CASCADE"))
    entity_type: Mapped[str] = mapped_column(String(12))         # course|program
    entity_key: Mapped[str] = mapped_column(String(160))         # course code or program slug (stable across re-loads)
    reason: Mapped[str] = mapped_column(String(32))
    severity: Mapped[str] = mapped_column(String(8))             # blocking|warn
    detail: Mapped[dict] = mapped_column(JsonType, default=dict)
    status: Mapped[str] = mapped_column(String(10), default="open")  # open|resolved|dismissed
    resolution_note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (UniqueConstraint("edition_id", "entity_type", "entity_key", "reason"),
                      Index("ix_review_edition_status", "edition_id", "status"))


# ------------------------------------------------------------------ accounts + saved plans
class User(Base):
    """A signed-in student. Identified only by a school-verified email; nothing else about them is stored."""
    __tablename__ = "app_user"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    email: Mapped[str] = mapped_column(String(254), unique=True)         # lower-cased
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LoginToken(Base):
    """One-time sign-in link. Only a hash of the token is stored; also the record that rate limits are counted from."""
    __tablename__ = "login_token"
    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    email: Mapped[str] = mapped_column(String(254))
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    ip_hash: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (Index("ix_login_token_email_created", "email", "created_at"), Index("ix_login_token_ip_created", "ip_hash", "created_at"))


class AuthSession(Base):
    __tablename__ = "auth_session"
    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Plan(Base):
    """A student's saved plan. `data` is the planner board (entry term, programs, courses); it names courses by code, not row id,
    so it survives catalog re-ingestion. `version` increments on every save (optimistic concurrency)."""
    __tablename__ = "plan"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)         # random hex: not enumerable
    user_id: Mapped[int] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    edition_id: Mapped[int | None] = mapped_column(ForeignKey("catalog_edition.id", ondelete="SET NULL"))
    catalog_label: Mapped[str] = mapped_column(String(20), default="")
    name: Mapped[str] = mapped_column(String(80))
    data: Mapped[dict] = mapped_column(JsonType, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PlanVersion(Base):
    """Snapshot of a plan as it was BEFORE a save; the last few are kept so a mistake can be undone."""
    __tablename__ = "plan_version"
    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[str] = mapped_column(ForeignKey("plan.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(80))
    data: Mapped[dict] = mapped_column(JsonType, default=dict)
    saved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SharedPlan(Base):
    """A read-only snapshot of a plan, reachable by an unguessable link. Only a hash of the token is stored, so the table
    cannot be used to rebuild links. The owner's email is never copied here; deleting the account deletes its shares."""
    __tablename__ = "shared_plan"
    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    edition_id: Mapped[int | None] = mapped_column(ForeignKey("catalog_edition.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(80))
    data: Mapped[dict] = mapped_column(JsonType, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RegistrationSession(Base):
    """One registration day: the courses a student set out to register for in one term, and what happened to each (registered,
    full, swapped). Works without an account: the client holds an unguessable token and only its hash is stored. `data` is
    the plan snapshot plus the ordered items; `version` is bumped on every tap so two open tabs cannot overwrite each other."""
    __tablename__ = "registration_session"
    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    edition_id: Mapped[int | None] = mapped_column(ForeignKey("catalog_edition.id", ondelete="SET NULL"))
    term_key: Mapped[str | None] = mapped_column(String(16))
    data: Mapped[dict] = mapped_column(JsonType, default=dict)
    version: Mapped[int] = mapped_column(default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


# ---- offering history: which terms a course actually ran (school-level, not tied to a catalog edition) ----
class SourceRun(Base):
    """One read of a school's schedule data: where it came from, when, what it returned. Every section row points to the run that wrote it."""
    __tablename__ = "source_run"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    source: Mapped[str] = mapped_column(String(80))                 # "unc-class-search", "file:sections.json", ...
    term_code: Mapped[str | None] = mapped_column(String(16))      # the term this run covered, when it covers one
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="running")   # running|ok|failed
    stats: Mapped[dict] = mapped_column(JsonType, default=dict)


class Term(Base):
    """A school term, and whether we hold its COMPLETE section list. Only `complete` terms count as evidence that a course did not run."""
    __tablename__ = "term"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    code: Mapped[str] = mapped_column(String(16))                   # "2026-fall"
    year: Mapped[int] = mapped_column(Integer)
    season: Mapped[str] = mapped_column(String(10))                 # fall | spring (summer is not counted yet)
    kind: Mapped[str] = mapped_column(String(12), default="past")   # past | announced (a published schedule for a coming term)
    complete: Mapped[bool] = mapped_column(default=False)
    sections: Mapped[list["Section"]] = relationship(back_populates="term", cascade="all, delete-orphan")
    __table_args__ = (UniqueConstraint("school_id", "code"),)


class Section(Base):
    __tablename__ = "section"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    term_id: Mapped[int] = mapped_column(ForeignKey("term.id", ondelete="CASCADE"))
    source_run_id: Mapped[int | None] = mapped_column(ForeignKey("source_run.id", ondelete="SET NULL"))
    course_code: Mapped[str] = mapped_column(String(20))
    cross_listed: Mapped[list] = mapped_column(JsonType, default=list)     # other codes the same section is taught under
    section_number: Mapped[str] = mapped_column(String(20), default="")
    component: Mapped[str] = mapped_column(String(12), default="lecture")  # lecture | lab | discussion | other
    linked_group: Mapped[str | None] = mapped_column(String(40))           # sections that must be taken together (Duke lecture + discussion)
    meetings: Mapped[list] = mapped_column(JsonType, default=list)         # [{"days": [0,2,4], "start": "09:00", "end": "09:50"}]; no entry = no fixed time (TBD)
    mode: Mapped[str] = mapped_column(String(12), default="in-person")
    status: Mapped[str] = mapped_column(String(12), default="open")        # open | waitlist | closed | cancelled
    term: Mapped["Term"] = relationship(back_populates="sections")
    seat_readings: Mapped[list["SeatReading"]] = relationship(back_populates="section", cascade="all, delete-orphan")
    __table_args__ = (UniqueConstraint("term_id", "course_code", "section_number"), Index("ix_section_school_course", "school_id", "course_code"))


class SeatReading(Base):
    """Seats at one moment. `available` NULL means we do not know (never zero)."""
    __tablename__ = "seat_reading"
    id: Mapped[int] = mapped_column(primary_key=True)
    section_id: Mapped[int] = mapped_column(ForeignKey("section.id", ondelete="CASCADE"), index=True)
    source_run_id: Mapped[int | None] = mapped_column(ForeignKey("source_run.id", ondelete="SET NULL"))
    available: Mapped[int | None] = mapped_column(Integer)
    total: Mapped[int | None] = mapped_column(Integer)
    read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    section: Mapped["Section"] = relationship(back_populates="seat_readings")


class OfferingPatternRow(Base):
    """The computed label for one course, rebuilt from sections whenever they change (offerings/store.py). A cache, never a source of truth."""
    __tablename__ = "offering_pattern"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("school.id"))
    course_code: Mapped[str] = mapped_column(String(20))
    data: Mapped[dict] = mapped_column(JsonType, default=dict)     # OfferingPattern.to_dict()
    label: Mapped[str | None] = mapped_column(String(20))
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    __table_args__ = (UniqueConstraint("school_id", "course_code"),)
