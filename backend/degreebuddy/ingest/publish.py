"""Stage 6: promote a reviewed draft edition to published (and archive the previous one)."""
from __future__ import annotations
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from degreebuddy.db.models import CatalogEdition, ReviewItem


class PublishBlocked(Exception):
    def __init__(self, items):
        self.items = items
        super().__init__(f"{len(items)} blocking review item(s) are still open")


def publish_edition(session: Session, edition_id: int) -> CatalogEdition:
    ed = session.get(CatalogEdition, edition_id)
    if ed.status != "draft":
        raise ValueError(f"edition is {ed.status}, not draft")
    blocking = session.query(ReviewItem).filter_by(edition_id=ed.id, status="open", severity="blocking").all()
    if blocking:
        raise PublishBlocked([(i.entity_type, i.entity_key, i.reason) for i in blocking])
    for prev in session.query(CatalogEdition).filter_by(school_id=ed.school_id, status="published"):
        prev.status = "archived"
    ed.status, ed.published_at = "published", datetime.now(timezone.utc)
    session.commit()
    return ed
