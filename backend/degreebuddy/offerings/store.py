"""Store section data and keep the offering labels in step with it. Shared code: knows no school, no site."""
from __future__ import annotations
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from degreebuddy.core.adapter import CourseSource
from degreebuddy.core.model import SectionRow
from degreebuddy.db.models import OfferingPatternRow, School, Section, SeatReading, SourceRun, Term
from degreebuddy.offerings.labels import OfferingPattern, compute_pattern, season_of, term_order

KINDS = ("past", "announced")


def _term(session: Session, school: School, code: str) -> Term:
    t = session.query(Term).filter_by(school_id=school.id, code=code).one_or_none()
    if t is None:
        season = season_of(code)                      # raises on a bad code
        t = Term(school_id=school.id, code=code, year=term_order(code)[0], season=season)
        session.add(t)
        session.flush()
    return t


def store_term(session: Session, school: School, term_code: str, rows: list[SectionRow], *, source: str, kind: str = "past",
               complete: bool = True, now: datetime | None = None) -> SourceRun:
    """Replace everything stored for (school, term) with `rows`. `complete` says the list is the term's FULL schedule; only then does a
    missing course count as "did not run". Seat numbers become a SeatReading (unknown stays NULL)."""
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {KINDS}")
    now = now or datetime.now(timezone.utc)
    run = SourceRun(school_id=school.id, source=source, term_code=term_code, started_at=now)
    session.add(run)
    t = _term(session, school, term_code)
    session.flush()
    old = session.query(Section.id).filter_by(term_id=t.id).scalar_subquery()
    session.query(SeatReading).filter(SeatReading.section_id.in_(old)).delete(synchronize_session=False)     # explicit: SQLite does not cascade
    session.query(Section).filter_by(term_id=t.id).delete(synchronize_session=False)
    session.expire_all()                                                                                    # bulk deletes leave stale objects behind
    seen: set[tuple[str, str]] = set()
    n = 0
    for r in rows:
        key = (r.course_code, r.section_number)
        if key in seen:
            continue                                   # a source that repeats a row must not make the term fail
        seen.add(key)
        sec = Section(school_id=school.id, term_id=t.id, source_run_id=run.id, course_code=r.course_code, cross_listed=list(r.cross_listed),
                      section_number=r.section_number, component=r.component, linked_group=r.linked_group, meetings=list(r.meetings), mode=r.mode, status=r.status)
        session.add(sec)
        if r.available is not None or r.total is not None:
            sec.seat_readings.append(SeatReading(source_run_id=run.id, available=r.available, total=r.total, read_at=now))
        n += 1
    t.kind, t.complete = kind, complete and bool(n)       # an empty answer is never "complete": it is far more likely a failed read
    run.status, run.finished_at, run.stats = "ok", now, {"sections": n, "complete": t.complete}
    session.flush()
    return run


def ingest_source(session: Session, school: School, source: CourseSource, terms: list[str] | None = None, *, kind: str = "past") -> dict[str, int]:
    """Fetch and store each term; a term that fails is recorded as a failed run and does not stop the others."""
    out: dict[str, int] = {}
    for code in terms or source.terms():
        try:
            rows = source.fetch_sections(code)
        except Exception as e:                         # noqa: BLE001  a bad term must not poison the rest
            session.add(SourceRun(school_id=school.id, source=type(source).__name__, term_code=code, status="failed", finished_at=datetime.now(timezone.utc), stats={"error": str(e)[:300]}))
            out[code] = -1
            continue
        store_term(session, school, code, rows, source=type(source).__name__, kind=kind)
        out[code] = len(rows)
    session.flush()
    return out


def compute_patterns(session: Session, school: School) -> dict[str, OfferingPattern]:
    """Labels for every course that appears in any stored section, from the school's complete past terms."""
    terms = session.query(Term).filter_by(school_id=school.id).all()
    covered = [t.code for t in terms if t.complete and t.kind == "past"]
    by_id = {t.id: t.code for t in terms if t.complete and t.kind == "past"}
    offered: dict[str, set[str]] = {}
    for code, cross, term_id in session.query(Section.course_code, Section.cross_listed, Section.term_id).filter(Section.school_id == school.id, Section.term_id.in_(by_id)):
        for c in [code, *(cross or [])]:               # a cross-listed section counts under every code; a term counts once per code
            offered.setdefault(c, set()).add(by_id[term_id])
    return {c: compute_pattern(c, ts, covered) for c, ts in offered.items()}


def recompute_patterns(session: Session, school: School, known_codes: set[str] | None = None) -> int:
    """Rebuild the cache table. `known_codes` (catalog course codes) also get a row, so a catalog course with NO sections is labelled
    no-recent-record (COMP 487) instead of being silently absent."""
    pats = compute_patterns(session, school)
    covered = sorted({t.code for t in session.query(Term).filter_by(school_id=school.id, complete=True, kind="past")}, key=term_order)
    for c in (known_codes or set()) - set(pats):
        pats[c] = compute_pattern(c, set(), covered)
    session.query(OfferingPatternRow).filter_by(school_id=school.id).delete()
    now = datetime.now(timezone.utc)
    for c, p in pats.items():
        session.add(OfferingPatternRow(school_id=school.id, course_code=c, data=p.to_dict(), label=p.label, computed_at=now))
    session.flush()
    return len(pats)


def load_patterns(session: Session, school_id: int) -> dict[str, OfferingPattern]:
    return {r.course_code: OfferingPattern.from_dict(r.data) for r in session.query(OfferingPatternRow).filter_by(school_id=school_id)}


def announced_terms(session: Session, school_id: int) -> dict[str, set[str]]:
    """{course code: announced terms it has a section in}. A school's published schedule beats history for those terms."""
    ann = {t.id: t.code for t in session.query(Term).filter_by(school_id=school_id, kind="announced")}
    out: dict[str, set[str]] = {}
    if not ann:
        return out
    for code, cross, term_id in session.query(Section.course_code, Section.cross_listed, Section.term_id).filter(Section.school_id == school_id, Section.term_id.in_(ann)):
        for c in [code, *(cross or [])]:
            out.setdefault(c, set()).add(ann[term_id])
    return out
