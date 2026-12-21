"""Stage 1: fetch pages politely and snapshot them untouched into raw_page."""
from __future__ import annotations
import gzip
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from degreebuddy.core.fetch import PoliteFetcher
from degreebuddy.db.models import CrawlRun, RawPage, School
from degreebuddy.ingest.hashing import stable_hash
from degreebuddy.schools.base import SchoolConfig


def get_or_create_school(session: Session, cfg: SchoolConfig) -> School:
    school = session.query(School).filter_by(slug=cfg.slug).one_or_none()
    snapshot = {"catalog_year": cfg.catalog_year, "attribute_namespaces": cfg.attribute_namespaces, "program_kinds": list(cfg.program_kinds),
                "evaluable_condition_kinds": list(cfg.evaluable_condition_kinds), "theme": cfg.theme, "attribute_labels": cfg.attribute_labels, "filter_attributes": list(cfg.filter_attributes), "engine": cfg.engine, "email_domains": list(cfg.email_domains)}
    if school is None:
        school = School(slug=cfg.slug, name=cfg.name, config=snapshot)
        session.add(school)
    else:
        school.name, school.config = cfg.name, snapshot
    session.flush()
    return school


def crawl(session: Session, cfg: SchoolConfig, fetcher: PoliteFetcher, limit: int | None = None, progress=lambda *_: None) -> CrawlRun:
    school = get_or_create_school(session, cfg)
    run = CrawlRun(school_id=school.id)
    session.add(run); session.flush()
    sitemap = fetcher.get(cfg.sitemap_url)
    if sitemap["status"] != 200:
        run.status, run.finished_at = "failed", datetime.now(timezone.utc)
        run.stats = {"error": f"sitemap HTTP {sitemap['status']}"}
        session.commit()
        return run
    adapter = cfg.make_adapter(sitemap["text"])
    plan = {"sitemap": [cfg.sitemap_url], "course": adapter.course_page_urls(), "program": adapter.program_page_urls(), "extra": adapter.extra_page_urls()}
    failed, stored = [], 0
    for kind, urls in plan.items():
        for i, url in enumerate(urls if limit is None or kind == "sitemap" else urls[:limit]):
            try:
                rec = fetcher.get(url)
            except Exception as e:  # robots disallow, network...
                failed.append({"url": url, "error": repr(e)[:200]}); continue
            if rec["status"] != 200:
                failed.append({"url": url, "status": rec["status"]}); continue
            session.add(RawPage(crawl_run_id=run.id, url=url, kind=kind, status_code=200, content_hash=stable_hash(rec["text"]),
                                body_gz=gzip.compress(rec["text"].encode()), fetched_at=datetime.now(timezone.utc)))
            stored += 1
            if i % 25 == 0:
                progress(kind, i, len(urls))
    run.status = "ok" if not failed else "partial"
    run.finished_at = datetime.now(timezone.utc)
    run.stats = {"planned": {k: len(v) for k, v in plan.items()}, "stored": stored, "failed": failed[:50], "failed_count": len(failed)}
    session.commit()
    return run


def read_page(page: RawPage) -> str:
    return gzip.decompress(page.body_gz).decode()
