"""Review dashboard: compare what was read from a catalog with the catalog itself, and record the verdict.

Open only to signed-in users whose email is listed in DEGREEBUDDY_ADMIN_EMAILS; with the setting blank nobody gets in.
Draft editions are included, so a catalog year can be checked before it is published.
"""
from __future__ import annotations
from typing import Literal
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from degreebuddy.api import catalog_page
from degreebuddy.api.student_routes import engine_config
from degreebuddy.auth import service
from degreebuddy.core.fixes import apply_fixes
from degreebuddy.core.rules import ProgramRequirements, Requisites, course_codes
from degreebuddy.db.models import CatalogEdition, Course, CourseAlias, Program, ProgramRule, RequisiteRule, ReviewItem, School, User
from degreebuddy.engine.catalog import trust_level
from degreebuddy.ingest import review
from degreebuddy.ingest.hashing import stable_hash

Kind = Literal["program", "course"]
MODELS = {"program": (Program, Program.slug, Program.name, ProgramRule, ProgramRule.program_id),
          "course": (Course, Course.code, Course.title, RequisiteRule, RequisiteRule.course_id)}


class Verdict(BaseModel):
    model_config = {"extra": "forbid"}
    type: Kind
    key: str = Field(max_length=160)
    action: Literal["approve", "flag", "undo"]
    note: str = Field(default="", max_length=1000)
    seen: str = Field(max_length=64)          # fingerprint of the rule the reviewer was looking at


def build_router(db, on_program_change=lambda edition_id, slug, trust: None) -> APIRouter:
    r = APIRouter(prefix="/admin/review")

    def reviewer(s: Session = Depends(db), pf_session: str | None = Cookie(default=None)) -> User:
        u = service.user_for_session(s, pf_session)
        if u is None:
            raise HTTPException(401, "sign in required")
        if not service.is_admin(u.email):
            raise HTTPException(403, "this account cannot review catalogs")
        return u

    def csrf(x_degreebuddy_csrf: str | None = Header(default=None)):
        if x_degreebuddy_csrf != "1":
            raise HTTPException(403, "missing CSRF header")

    def find(s: Session, edition_id: int, kind: Kind, key: str):
        model, key_col, *_ = MODELS[kind]
        row = s.query(model).filter(model.edition_id == edition_id, key_col == key).one_or_none()
        if row is None:
            raise HTTPException(404, f"{kind} not found")
        return row, (row.rule if kind == "program" else row.requisite_rule)

    def in_use(s: Session, edition_id: int, kind: Kind, key: str, rule) -> dict | None:
        """The rules students are audited against: what is stored, plus the corrections that ship with the code (core/fixes.py)."""
        if rule is None or kind == "course":
            return rule and rule.rules
        ed = s.get(CatalogEdition, edition_id)
        return apply_fixes(key, rule.rules, engine_config(s.get(School, ed.school_id)).rule_fixes.get(ed.label, {}))

    def items_of(s: Session, edition_id: int, kind: Kind, key: str | None = None):
        q = s.query(ReviewItem).filter_by(edition_id=edition_id, entity_type=kind, status="open")
        return (q.filter_by(entity_key=key) if key is not None else q).order_by(ReviewItem.id)

    @r.get("/editions", dependencies=[Depends(reviewer)])
    def editions(s: Session = Depends(db)):
        rows = s.query(CatalogEdition, School).join(School).order_by(School.name, CatalogEdition.label.desc())
        return [{"id": e.id, "label": e.label, "status": e.status, "school": sc.name, "short_name": sc.config.get("theme", {}).get("short_name")} for e, sc in rows]

    @r.get("/{edition_id}/items", dependencies=[Depends(reviewer)])
    def items(edition_id: int, type: Kind = "program", s: Session = Depends(db)):
        """Everything with rules to check. Courses the catalog lists without any requisites have nothing to compare, so they are left out."""
        model, key_col, name_col, rule, owner = MODELS[type]
        q = s.query(key_col, name_col, model.kind if type == "program" else model.subject, rule.status, rule.confidence, rule.reviewed_by)
        q = q.select_from(model).outerjoin(rule, owner == model.id).filter(model.edition_id == edition_id)
        if type == "course":
            q = q.filter(or_(rule.id.is_not(None), model.requisites_text != ""))
        flagged = {k for (k,) in s.query(ReviewItem.entity_key).filter_by(edition_id=edition_id, entity_type=type, status="open", reason=review.FLAGGED)}
        return [{"key": k, "name": n, "group": g, "state": "flagged" if k in flagged else "approved" if st == "approved" else "open",
                 "confidence": conf, "has_rule": st is not None, "reviewed_by": by} for k, n, g, st, conf, by in q.order_by(key_col)]

    def detail(s: Session, edition_id: int, kind: Kind, key: str) -> dict:
        row, rule = find(s, edition_id, kind, key)
        rules = in_use(s, edition_id, kind, key, rule)
        codes: set[str] = set()
        if rules:
            codes = review._program_codes(ProgramRequirements.model_validate(rules)) if kind == "program" else course_codes(Requisites.model_validate(rules).root)
        titles = dict(s.query(Course.code, Course.title).filter(Course.edition_id == edition_id, Course.code.in_(codes)).all()) if codes else {}
        rest = codes - set(titles)
        if rest:
            titles |= dict(s.query(CourseAlias.code, Course.title).join(Course, CourseAlias.course_id == Course.id)
                           .filter(CourseAlias.edition_id == edition_id, CourseAlias.code.in_(rest)).all())
        open_items = items_of(s, edition_id, kind, key).all()
        flag = next((i for i in open_items if i.reason == review.FLAGGED), None)
        out = {"type": kind, "key": key, "name": row.name if kind == "program" else row.title, "url": row.url if kind == "program" else row.source_url,
               "state": "flagged" if flag else "approved" if rule and rule.status == "approved" else "open", "note": flag.detail.get("note", "") if flag else "",
               "rule": rule and {"rules": rules, "corrected": rules != rule.rules, "confidence": rule.confidence, "status": rule.status, "reviewed_by": rule.reviewed_by,
                                 "updated_at": service.aware(rule.updated_at).isoformat()},
               "seen": stable_hash(rules) if rules else "", "titles": titles,
               "reasons": [i.reason for i in open_items if i.reason != review.FLAGGED]}
        if kind == "course":
            out["course"] = {"credits": [row.credits_min, row.credits_max], "description": row.description, "requisites_text": row.requisites_text,
                             "grading": row.grading, "repeat_rules": row.repeat_rules, "attributes": row.attributes,
                             "aliases": [{"code": a.code, "kind": a.kind} for a in row.aliases]}
        return out

    @r.get("/{edition_id}/item", dependencies=[Depends(reviewer)])
    def item(edition_id: int, type: Kind, key: str = Query(max_length=160), s: Session = Depends(db)):
        return detail(s, edition_id, type, key)

    @r.get("/{edition_id}/source", dependencies=[Depends(reviewer)])
    def source(edition_id: int, type: Kind, key: str = Query(max_length=160), s: Session = Depends(db)):
        row, _ = find(s, edition_id, type, key)
        url = row.url if type == "program" else row.source_url
        s.rollback()                       # give the database connection back before waiting on the school's site
        try:
            return catalog_page.source_for(url, key if type == "course" else None)
        except catalog_page.PageError as e:
            raise HTTPException(502, str(e))

    @r.post("/{edition_id}/verdict", dependencies=[Depends(csrf)])
    def verdict(edition_id: int, body: Verdict, s: Session = Depends(db), user: User = Depends(reviewer)):
        row, rule = find(s, edition_id, body.type, body.key)
        rules = in_use(s, edition_id, body.type, body.key, rule)
        if body.seen != (stable_hash(rules) if rules else ""):
            raise HTTPException(409, "These rules changed since you opened them. Reload and check again.")
        if body.action == "approve":
            if rule is None:
                raise HTTPException(422, "There are no rules to approve yet.")
            review.approve_rule(s, edition_id, body.type, body.key, user.email[:120])
        elif body.action == "flag":
            if not body.note.strip():
                raise HTTPException(422, "Say what is wrong so it can be fixed.")
            review.flag_rule(s, edition_id, body.type, body.key, user.email[:120], body.note.strip())
        else:
            review.reset_rule(s, edition_id, body.type, body.key)
        if body.type == "program" and rule is not None:
            on_program_change(edition_id, body.key, trust_level(rule.status, rule.confidence))
        return detail(s, edition_id, body.type, body.key)

    return r
