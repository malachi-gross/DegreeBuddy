"""Compare two catalog editions (what changed since last year / last crawl)."""
from __future__ import annotations
from sqlalchemy.orm import Session
from degreebuddy.db.models import Course, Program


def _by(session, model, key, edition_id):
    return {getattr(r, key): r for r in session.query(model).filter_by(edition_id=edition_id)}


def diff_editions(session: Session, old_id: int, new_id: int) -> dict:
    out: dict = {}
    for label, model, key in (("courses", Course, "code"), ("programs", Program, "slug")):
        old, new = _by(session, model, key, old_id), _by(session, model, key, new_id)
        changed = []
        for k in sorted(old.keys() & new.keys()):
            if old[k].content_hash != new[k].content_hash:
                fields = [f for f in ("title", "credits_min", "credits_max", "description", "requisites_text", "grading", "attributes", "name", "kind", "blocks")
                          if hasattr(old[k], f) and getattr(old[k], f) != getattr(new[k], f)]
                changed.append({"key": k, "fields": fields})
        out[label] = {"added": sorted(new.keys() - old.keys()), "removed": sorted(old.keys() - new.keys()), "changed": changed}
    out["requisites_changed"] = [c["key"] for c in out["courses"]["changed"] if "requisites_text" in c["fields"]]
    return out
