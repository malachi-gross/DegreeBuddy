"""Stage 5: turn parse results into a human review queue, and let humans resolve it.

Idempotent: re-running never duplicates items, never reopens something a human dismissed unless the
underlying detail changed, and auto-resolves items whose cause has disappeared.
"""
from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime, timezone
from sqlalchemy.orm import Session, selectinload
from degreebuddy.core.rules import ProgramRequirements, Requisites, SelectNode, course_codes, walk
from degreebuddy.db.models import CatalogEdition, Course, CourseAlias, Program, ReviewItem, School
from degreebuddy.ingest.hashing import stable_hash


FLAGGED = "FLAGGED"          # a person said the rule is wrong; only a person clears it


@dataclass(frozen=True)
class ReviewPolicy:
    blocking: frozenset = frozenset({("course", "NO_RULE"), ("program", "NO_RULE"), ("program", "LOW_CONFIDENCE")})


def _now():
    return datetime.now(timezone.utc)


def _attr_namespaces(program_rules: ProgramRequirements) -> set[str]:
    out: set[str] = set()
    for s in program_rules.sections:
        for n in walk(s.root):
            if isinstance(n, SelectNode):
                filters = n.pool.include + n.pool.exclude + [f for sl in n.sub for f in (sl.where + sl.exclude)]
                for f in filters:
                    out.update(a.split(":")[0] for a in f.attributes)
    return out


def _program_codes(pr: ProgramRequirements) -> set[str]:
    codes: set[str] = set()
    for s in pr.sections:
        codes |= course_codes(s.root)
    for c in pr.constraints:
        codes.update(c.codes)
    return codes


def desired_items(session: Session, edition: CatalogEdition, policy: ReviewPolicy = ReviewPolicy()) -> dict[tuple, dict]:
    school: School = session.get(School, edition.school_id)
    namespaces = set(school.config.get("attribute_namespaces", {}))
    known = {c for (c,) in session.query(Course.code).filter_by(edition_id=edition.id)}
    known |= {c for (c,) in session.query(CourseAlias.code).filter_by(edition_id=edition.id)}
    want: dict[tuple, dict] = {}

    def add(etype, key, reason, detail=None):
        sev = "blocking" if (etype, reason) in policy.blocking else "warn"
        want[(etype, key, reason)] = {"severity": sev, "detail": detail or {}}

    for c in session.query(Course).filter(Course.edition_id == edition.id, Course.requisites_text != "").options(selectinload(Course.requisite_rule)):
        r = c.requisite_rule
        if r is None:
            add("course", c.code, "NO_RULE", {"requisites_text": c.requisites_text}); continue
        if r.status in ("approved", "rejected"):
            continue
        req = Requisites.model_validate(r.rules)
        if req.confidence == "low":
            add("course", c.code, "LOW_CONFIDENCE", {"text": c.requisites_text})
        if req.ambiguities:
            add("course", c.code, "AMBIGUITIES", {"items": req.ambiguities})
        if req.unparsed:
            add("course", c.code, "UNPARSED_TEXT", {"text": req.unparsed})
        dangling = sorted(course_codes(req.root) - known)
        if dangling:
            add("course", c.code, "DANGLING_REF", {"codes": dangling})
    for p in session.query(Program).filter_by(edition_id=edition.id).options(selectinload(Program.rule)):
        if not p.blocks:
            add("program", p.slug, "EMPTY_PROGRAM", {"name": p.name}); continue
        r = p.rule
        if r is None:
            add("program", p.slug, "NO_RULE"); continue
        if r.status in ("approved", "rejected"):
            continue
        pr = ProgramRequirements.model_validate(r.rules)
        if pr.confidence == "low":
            add("program", p.slug, "LOW_CONFIDENCE")
        if pr.ambiguities:
            add("program", p.slug, "AMBIGUITIES", {"items": pr.ambiguities})
        if pr.unparsed:
            add("program", p.slug, "UNPARSED_TEXT", {"text": pr.unparsed[:2000]})
        dangling = sorted(_program_codes(pr) - known)
        if dangling:
            add("program", p.slug, "DANGLING_REF", {"codes": dangling})
        bad_ns = sorted(_attr_namespaces(pr) - namespaces)
        if bad_ns:
            add("program", p.slug, "UNKNOWN_ATTRIBUTE_NAMESPACE", {"namespaces": bad_ns})
    return want


def evaluate_review(session: Session, edition: CatalogEdition, policy: ReviewPolicy = ReviewPolicy()) -> dict:
    want = desired_items(session, edition, policy)
    have = {(i.entity_type, i.entity_key, i.reason): i for i in session.query(ReviewItem).filter_by(edition_id=edition.id)}
    created = reopened = auto_resolved = 0
    for key, w in want.items():
        h = stable_hash(w["detail"])
        item = have.get(key)
        if item is None:
            session.add(ReviewItem(edition_id=edition.id, entity_type=key[0], entity_key=key[1], reason=key[2], severity=w["severity"],
                                   detail={**w["detail"], "_hash": h}))
            created += 1
        else:
            item.severity = w["severity"]
            if item.detail.get("_hash") != h:
                item.detail = {**w["detail"], "_hash": h}
                if item.status != "open":
                    item.status, item.resolved_at, item.resolution_note = "open", None, "reopened: underlying detail changed"; reopened += 1
    for key, item in have.items():
        if key not in want and item.status == "open" and item.reason != FLAGGED:
            item.status, item.resolved_at, item.resolution_note = "resolved", _now(), "auto: condition cleared"; auto_resolved += 1
    session.commit()
    return {"created": created, "reopened": reopened, "auto_resolved": auto_resolved, "open": open_counts(session, edition.id)}


def open_counts(session: Session, edition_id: int) -> dict:
    out = {"blocking": 0, "warn": 0}
    for sev, n in session.query(ReviewItem.severity, __import__("sqlalchemy").func.count()).filter_by(edition_id=edition_id, status="open").group_by(ReviewItem.severity):
        out[sev] = n
    return out


def resolve_item(session: Session, item_id: int, status: str = "resolved", note: str = "", by: str | None = None) -> ReviewItem:
    if status not in ("resolved", "dismissed"):
        raise ValueError("status must be resolved or dismissed")
    item = session.get(ReviewItem, item_id)
    item.status, item.resolution_note, item.resolved_at = status, f"{note} [{by}]" if by else note, _now()
    session.commit()
    return item


def bulk_resolve(session: Session, edition_id: int, reason: str, status: str, note: str, by: str | None = None) -> int:
    items = session.query(ReviewItem).filter_by(edition_id=edition_id, reason=reason, status="open").all()
    for i in items:
        i.status, i.resolution_note, i.resolved_at = status, f"{note} [{by}]" if by else note, _now()
    session.commit()
    return len(items)


def _rule(session: Session, edition_id: int, entity_type: str, key: str):
    if entity_type == "course":
        return session.query(Course).filter_by(edition_id=edition_id, code=key).one().requisite_rule
    return session.query(Program).filter_by(edition_id=edition_id, slug=key).one().rule


def _unapprove(session: Session, edition_id: int, entity_type: str, key: str) -> None:
    """Back to unreviewed: the parser's own status again, and the questions that the approval closed are open again."""
    row = _rule(session, edition_id, entity_type, key)
    if row is None or row.status != "approved":
        return
    clean = row.confidence == "high" and not row.rules.get("ambiguities") and not row.rules.get("unparsed")
    row.status, row.reviewed_by = "auto" if clean else "needs_review", None
    for i in session.query(ReviewItem).filter_by(edition_id=edition_id, entity_type=entity_type, entity_key=key, status="resolved"):
        if i.reason != FLAGGED and (i.resolution_note or "").startswith("approved by "):
            i.status, i.resolved_at, i.resolution_note = "open", None, None


def flag_rule(session: Session, edition_id: int, entity_type: str, key: str, reviewer: str, note: str) -> None:
    """A person compared the rule with the catalog and it is wrong. Withdraws any approval and queues the note for fixing."""
    _unapprove(session, edition_id, entity_type, key)
    item = session.query(ReviewItem).filter_by(edition_id=edition_id, entity_type=entity_type, entity_key=key, reason=FLAGGED).one_or_none()
    if item is None:
        item = ReviewItem(edition_id=edition_id, entity_type=entity_type, entity_key=key, reason=FLAGGED)
        session.add(item)
    item.severity, item.status, item.resolved_at, item.resolution_note = "blocking", "open", None, None
    item.detail = {"note": note, "by": reviewer}
    session.commit()


def reset_rule(session: Session, edition_id: int, entity_type: str, key: str) -> None:
    """Undo a person's verdict, whichever it was."""
    _unapprove(session, edition_id, entity_type, key)
    for i in session.query(ReviewItem).filter_by(edition_id=edition_id, entity_type=entity_type, entity_key=key, reason=FLAGGED, status="open"):
        i.status, i.resolved_at, i.resolution_note = "resolved", _now(), "withdrawn by reviewer"
    session.commit()


def approve_rule(session: Session, edition_id: int, entity_type: str, key: str, reviewer: str) -> None:
    """Human sign-off on a parsed rule: marks it approved and closes its open items."""
    row = _rule(session, edition_id, entity_type, key)
    row.status, row.reviewed_by = "approved", reviewer
    for i in session.query(ReviewItem).filter_by(edition_id=edition_id, entity_type=entity_type, entity_key=key, status="open"):
        i.status, i.resolved_at, i.resolution_note = "resolved", _now(), f"approved by {reviewer}"
    session.commit()
