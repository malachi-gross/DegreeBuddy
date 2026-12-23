"""Read API over published catalog editions (+ token-gated admin review routes).

Public routes serve PUBLISHED editions only. Admin routes are disabled unless DEGREEBUDDY_ADMIN_TOKEN is set
(secure by default); real auth arrives with accounts in Phase 4.
"""
from __future__ import annotations
import hmac
import os
import threading
import time
from degreebuddy.core.env import env
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import String, cast, func, or_
from sqlalchemy.orm import Session, joinedload, sessionmaker
from degreebuddy.db.models import CatalogEdition, Course, CourseAlias, OfferingPatternRow, Program, ReviewItem, School
from degreebuddy.offerings import OfferingPattern, describe
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.engine.catalog import trust_level
from degreebuddy.engine.config import EngineConfig
from degreebuddy.api.admin_routes import build_router as build_admin_router
from degreebuddy.api.account_routes import build_router as build_account_router
from degreebuddy.api.advisor_routes import build_router as build_advisor_router, default_client as default_advisor_client
from degreebuddy.api.share_routes import build_router as build_share_router
from degreebuddy.api.registration_routes import build_router as build_registration_router
from degreebuddy.api.import_routes import build_router as build_import_router
from degreebuddy.api.student_routes import CatalogCache, build_router, servable


SCHOOLS_TTL_S = 60


def create_app(session_factory: sessionmaker | None = None, mailer=None, advisor_client=None) -> FastAPI:
    factory = session_factory or make_session_factory(make_engine())
    app = FastAPI(title="DegreeBuddy API", version="0.1")
    origins = [o for o in env("DEGREEBUDDY_CORS_ORIGINS", "http://localhost:3000").split(",") if o]
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["*"])

    def db():
        with factory() as s:
            yield s

    def published_edition(edition_id: int, s: Session) -> CatalogEdition:
        ed = s.get(CatalogEdition, edition_id)
        if ed is None or not servable(ed):
            raise HTTPException(404, "edition not found")
        return ed

    def admin(x_admin_token: str | None = Header(default=None)):
        token = env("DEGREEBUDDY_ADMIN_TOKEN")
        if not token or not x_admin_token or not hmac.compare_digest(token, x_admin_token):
            raise HTTPException(403, "admin access requires a valid X-Admin-Token")

    cache = CatalogCache()
    app.include_router(build_router(db, cache))

    def warm_catalogs():
        """Build the newest catalog of every school in the background, so the first student after a restart does not wait for it
        (it used to be the first request's problem: about 15 s on a hosted database). Off unless DEGREEBUDDY_WARM_CACHE=1."""
        if env("DEGREEBUDDY_WARM_CACHE") != "1":
            return
        def work():
            try:
                with factory() as s:
                    for sc in s.query(School).all():
                        q = s.query(CatalogEdition).filter_by(school_id=sc.id).order_by(CatalogEdition.label.desc())
                        ed = next((e for e in q if servable(e)), None)
                        if ed is not None:
                            cache.get(s, ed.id)
                            program_list(ed.id, s)
            except Exception:  # noqa: BLE001  warming is an optimisation; a failure must never stop the API
                pass
        threading.Thread(target=work, daemon=True, name="warm-catalogs").start()

    app.router.on_startup.append(warm_catalogs)
    app.include_router(build_account_router(db, mailer))
    app.include_router(build_share_router(db))
    app.include_router(build_registration_router(db, cache))
    app.include_router(build_import_router(db))
    app.include_router(build_advisor_router(db, (lambda: advisor_client) if advisor_client else default_advisor_client, cache, factory))

    @app.get("/health")
    def health():
        return {"ok": True}

    schools_cache: dict[bool, tuple[float, list[dict]]] = {}

    @app.get("/schools")
    def schools(s: Session = Depends(db)):
        """Every page waits for this list and it changes only when a catalog is published, so it is kept for a minute."""
        drafts = env("DEGREEBUDDY_ALLOW_DRAFT") == "1"
        hit = schools_cache.get(drafts)
        if hit and time.monotonic() - hit[0] < SCHOOLS_TTL_S:
            return hit[1]
        out = []
        for sc in s.query(School).order_by(School.name):
            q = s.query(CatalogEdition).filter_by(school_id=sc.id)
            if not drafts:
                q = q.filter_by(status="published")
            eds = q.order_by(CatalogEdition.label).all()        # oldest catalog year first
            ed = eds[-1] if eds else None                        # the newest year is the default
            out.append({"slug": sc.slug, "name": sc.name, "theme": sc.config.get("theme", {}), "attribute_labels": sc.config.get("attribute_labels", {}), "filter_attributes": sc.config.get("filter_attributes", []), "graduate_from": sc.config.get("graduate_from", 700), "email_domains": sc.config.get("email_domains", []), "portal": sc.config.get("portal", {}), "registration": sc.config.get("registration", {}), "supports": sc.config.get("supports", {}), "sample_plan": sc.config.get("sample_plan", []), "calendar": EngineConfig.from_dict(sc.config.get("engine")).public(), "published_edition": ed and {"id": ed.id, "label": ed.label, "status": ed.status}, "editions": [{"id": x.id, "label": x.label, "status": x.status} for x in eds]})
        schools_cache[drafts] = (time.monotonic(), out)
        return out

    @app.get("/editions/{edition_id}/courses")
    def courses(edition_id: int, q: str | None = None, subject: list[str] = Query([]), level: int | None = None, level_min: int | None = None, attr: list[str] = Query([]), limit: int = Query(25, le=100), offset: int = 0, s: Session = Depends(db)):
        published_edition(edition_id, s)
        query = s.query(Course).filter_by(edition_id=edition_id)
        subjects = [x.strip().upper() for x in subject if x.strip()]
        if subjects:  # several departments: a course in any of them
            query = query.filter(Course.subject.in_(subjects))
        digits = func.substr(Course.number, 1, 1)
        if level is not None:  # the hundreds digit: 1 = the 100s ... 9 = the 900s
            query = query.filter(digits == str(level))
        if level_min is not None:  # that hundreds digit and above (the school's graduate-only courses)
            query = query.filter(digits >= str(level_min), digits <= "9")
        wanted = [x.replace(chr(34), "") for x in attr if x.strip()]
        if wanted:  # exact attribute values, any namespace; a course carrying any one of them
            query = query.filter(or_(*[cast(Course.attributes, String).like(f'%"{x}"%') for x in wanted]))
        if q:
            like = f"%{q.strip()}%"
            # a course code matches with or without the space, hyphen or case: "comp550", "COMP-550" and "comp 550" all find COMP 550
            squashed = "".join(ch for ch in q.upper() if ch.isalnum() or ch == "&")
            by_code = func.replace(func.replace(func.upper(Course.code), " ", ""), "-", "").like(f"{squashed}%") if len(squashed) >= 3 else Course.code.ilike(like)
            query = query.filter(or_(Course.code.ilike(like), by_code, Course.title.ilike(like), Course.description.ilike(like)))
        total = query.count()
        rows = query.order_by(Course.code).offset(offset).limit(limit).all()
        hist = offering_info(s, school_id_of(s, edition_id), [c.code for c in rows])
        return {"total": total, "items": [{"code": c.code, "title": c.title, "credits": [c.credits_min, c.credits_max], "attributes": c.attributes, "offering": hist.get(c.code)} for c in rows]}

    @app.get("/editions/{edition_id}/attributes")
    def attributes(edition_id: int, s: Session = Depends(db)):
        """Filterable course attribute values with counts, most common first (keys come from the school's filter_attributes)."""
        ed = published_edition(edition_id, s)
        school = s.get(School, ed.school_id)
        keys = school.config.get("filter_attributes", []) if school else []
        counts: dict[str, int] = {}
        for (a,) in s.query(Course.attributes).filter_by(edition_id=edition_id):
            for k in keys:
                for v in (a or {}).get(k, []):
                    counts[v] = counts.get(v, 0) + 1
        return [{"value": v, "count": n} for v, n in sorted(counts.items(), key=lambda kv: -kv[1])]

    @app.get("/editions/{edition_id}/subjects")
    def subjects(edition_id: int, s: Session = Depends(db)):
        """Subject codes with course counts (for catalog filters)."""
        published_edition(edition_id, s)
        rows = s.query(Course.subject, func.count()).filter_by(edition_id=edition_id).group_by(Course.subject).order_by(Course.subject).all()
        return [{"subject": sub, "count": n} for sub, n in rows]

    @app.get("/editions/{edition_id}/courses/{code}")
    def course(edition_id: int, code: str, s: Session = Depends(db)):
        published_edition(edition_id, s)
        code = code.upper()
        c = s.query(Course).filter_by(edition_id=edition_id, code=code).one_or_none()
        if c is None:  # resolve cross-listed / retired codes to the canonical course
            al = s.query(CourseAlias).filter_by(edition_id=edition_id, code=code).first()
            c = al and al.course
        if c is None:
            raise HTTPException(404, "course not found")
        r = c.requisite_rule
        own_codes = [c.code, *(a.code for a in c.aliases)]                 # a cross-listed section counts under every code
        hist = offering_info(s, school_id_of(s, edition_id), own_codes)
        return {"code": c.code, "title": c.title, "credits": [c.credits_min, c.credits_max], "description": c.description, "grading": c.grading,
                "repeat_rules": c.repeat_rules, "attributes": c.attributes, "requisites_text": c.requisites_text,
                "requisites": r and {"rules": r.rules, "confidence": r.confidence, "status": r.status},
                "aliases": [{"code": a.code, "kind": a.kind} for a in c.aliases], "source_url": c.source_url,
                "offering": next((hist[x] for x in own_codes if x in hist), None)}

    def school_id_of(s: Session, edition_id: int) -> int | None:
        return s.query(CatalogEdition.school_id).filter_by(id=edition_id).scalar()

    def offering_info(s: Session, school_id: int | None, codes: list[str]) -> dict[str, dict | None]:
        """{code: {"label", "text"}} for the codes we have history for. History, worded as history: never a promise."""
        if school_id is None or not codes:
            return {}
        out: dict[str, dict | None] = {}
        for row in s.query(OfferingPatternRow).filter(OfferingPatternRow.school_id == school_id, OfferingPatternRow.course_code.in_(codes)):
            p = OfferingPattern.from_dict(row.data)
            if p.label is not None:
                out[row.course_code] = {"label": p.label, "text": describe(p)}
        return out

    program_cache: dict[int, tuple[float, list[dict]]] = {}

    def program_reviewed(edition_id: int, slug: str, trust: str) -> None:
        cache.set_trust(edition_id, slug, trust)
        program_cache.pop(edition_id, None)

    app.include_router(build_admin_router(db, program_reviewed))

    def program_list(edition_id: int, s: Session) -> list[dict]:
        """Every program of an edition, built with ONE joined query and kept for a few minutes: it used to lazy-load each program's rules
        one by one (hundreds of round trips to a hosted database, about 15 s)."""
        hit = program_cache.get(edition_id)
        if hit and time.monotonic() - hit[0] < 300:
            return hit[1]
        rows = [{"slug": p.slug, "name": p.name, "kind": p.kind, "url": p.url, "has_rules": bool(p.rule and p.rule.status != "rejected" and p.rule.rules.get("sections")),
                 "trust": trust_level(p.rule.status, p.rule.confidence) if p.rule else None}
                for p in s.query(Program).filter_by(edition_id=edition_id).options(joinedload(Program.rule)).order_by(Program.name)]
        program_cache[edition_id] = (time.monotonic(), rows)
        return rows

    @app.get("/editions/{edition_id}/programs")
    def programs(edition_id: int, kind: str | None = None, s: Session = Depends(db)):
        published_edition(edition_id, s)
        rows = program_list(edition_id, s)
        return [r for r in rows if not kind or r["kind"] == kind]

    @app.get("/editions/{edition_id}/programs/{slug}")
    def program(edition_id: int, slug: str, s: Session = Depends(db)):
        published_edition(edition_id, s)
        p = s.query(Program).filter_by(edition_id=edition_id, slug=slug).one_or_none()
        if p is None:
            raise HTTPException(404, "program not found")
        return {"slug": p.slug, "name": p.name, "kind": p.kind, "url": p.url, "sample_plan": p.sample_plan,
                "rules": p.rule and {"rules": p.rule.rules, "confidence": p.rule.confidence, "status": p.rule.status, "trust": trust_level(p.rule.status, p.rule.confidence)}}

    @app.get("/admin/editions/{edition_id}/review", dependencies=[Depends(admin)])
    def review_queue(edition_id: int, status: str = "open", severity: str | None = None, limit: int = Query(100, le=500), s: Session = Depends(db)):
        query = s.query(ReviewItem).filter_by(edition_id=edition_id, status=status)
        if severity:
            query = query.filter_by(severity=severity)
        return [{"id": i.id, "entity": [i.entity_type, i.entity_key], "reason": i.reason, "severity": i.severity, "detail": i.detail} for i in query.order_by(ReviewItem.id).limit(limit)]

    return app
