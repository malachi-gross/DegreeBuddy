"""Stage 3: upsert canonical objects into a DRAFT catalog edition. Idempotent; unchanged rows are not touched."""
from __future__ import annotations
from dataclasses import dataclass, field
from sqlalchemy.orm import Session
from degreebuddy.core.model import Course as CourseModel, ProgramRaw
from degreebuddy.db.models import CatalogEdition, Course, CourseAlias, Program, RequisiteRule, ProgramRule
from degreebuddy.ingest.crawl import get_or_create_school
from degreebuddy.ingest.hashing import stable_hash
from degreebuddy.ingest.parse import ParsedCatalog
from degreebuddy.schools.base import SchoolConfig


@dataclass
class LoadStats:
    courses_added: int = 0
    courses_updated: int = 0
    courses_removed: int = 0
    programs_added: int = 0
    programs_updated: int = 0
    programs_removed: int = 0
    unchanged: int = 0


def get_draft_edition(session: Session, cfg: SchoolConfig, crawl_run_id: int | None = None) -> CatalogEdition:
    school = get_or_create_school(session, cfg)
    ed = session.query(CatalogEdition).filter_by(school_id=school.id, label=cfg.catalog_year).one_or_none()
    if ed is None:
        ed = CatalogEdition(school_id=school.id, label=cfg.catalog_year, status="draft", crawl_run_id=crawl_run_id)
        session.add(ed); session.flush()
    elif ed.status != "draft":
        raise ValueError(f"edition {cfg.slug} {ed.label} is {ed.status}; ingest into a new label or unpublish first")
    elif crawl_run_id:
        ed.crawl_run_id = crawl_run_id
    return ed


def course_hash(c: CourseModel) -> str:
    return stable_hash(c.model_dump(exclude={"source_url"}))


def program_hash(p: ProgramRaw) -> str:
    return stable_hash({"name": p.name, "kind": p.program_type, "blocks": p.blocks, "rows": [r.model_dump(exclude=None if r.with_codes else {"with_codes"}) for r in p.rows], "plan": p.sample_plan})


def _set_aliases(session: Session, ed: CatalogEdition, row: Course, c: CourseModel):
    row.aliases.clear()
    seen = set()
    for code in c.same_as:
        if code != c.code and ("same_as", code) not in seen:
            row.aliases.append(CourseAlias(edition_id=ed.id, code=code, kind="same_as")); seen.add(("same_as", code))
    for code in c.formerly:
        row.aliases.append(CourseAlias(edition_id=ed.id, code=code, kind="formerly"))


def load_edition(session: Session, cfg: SchoolConfig, parsed: ParsedCatalog, crawl_run_id: int | None = None) -> tuple[CatalogEdition, LoadStats]:
    ed = get_draft_edition(session, cfg, crawl_run_id)
    st = LoadStats()
    existing = {c.code: c for c in session.query(Course).filter_by(edition_id=ed.id)}
    for code, c in parsed.courses.items():
        h = course_hash(c)
        fields = dict(subject=c.subject, number=c.number, title=c.title, credits_min=c.credits_min, credits_max=c.credits_max,
                      description=c.description, grading=c.grading, repeat_rules=c.repeat_rules, requisites_text=c.requisites_text,
                      attributes=c.attributes, source_url=c.source_url, content_hash=h)
        row = existing.pop(code, None)
        if row is None:
            row = Course(edition_id=ed.id, code=code, **fields); session.add(row); session.flush()
            st.courses_added += 1
        elif row.content_hash != h:
            for k, v in fields.items():
                setattr(row, k, v)
            st.courses_updated += 1
        else:
            st.unchanged += 1; continue
        _set_aliases(session, ed, row, c)
    for row in existing.values():
        session.delete(row); st.courses_removed += 1
    existing_p = {p.slug: p for p in session.query(Program).filter_by(edition_id=ed.id)}
    for slug, p in parsed.programs.items():
        h = program_hash(p)
        fields = dict(name=p.name, kind=p.program_type, url=p.url, blocks=p.blocks, sample_plan=p.sample_plan, content_hash=h)
        row = existing_p.pop(slug, None)
        if row is None:
            session.add(Program(edition_id=ed.id, slug=slug, **fields)); st.programs_added += 1
        elif row.content_hash != h:
            for k, v in fields.items():
                setattr(row, k, v)
            st.programs_updated += 1
        else:
            st.unchanged += 1
    for row in existing_p.values():
        session.delete(row); st.programs_removed += 1
    session.commit()
    return ed, st
