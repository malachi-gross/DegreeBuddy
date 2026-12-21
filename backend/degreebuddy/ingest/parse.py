"""Stage 2: raw snapshots -> canonical Course / ProgramRaw objects. Pure, offline, deterministic."""
from __future__ import annotations
from dataclasses import dataclass, field
from sqlalchemy.orm import Session
from degreebuddy.core.model import Course, ProgramRaw
from degreebuddy.db.models import RawPage
from degreebuddy.ingest.crawl import read_page
from degreebuddy.schools.base import SchoolConfig


@dataclass
class ParsedCatalog:
    courses: dict[str, Course] = field(default_factory=dict)
    programs: dict[str, ProgramRaw] = field(default_factory=dict)
    errors: list[dict] = field(default_factory=list)
    empty_pages: list[str] = field(default_factory=list)


def parse_run(session: Session, cfg: SchoolConfig, run_id: int) -> ParsedCatalog:
    pages = session.query(RawPage).filter_by(crawl_run_id=run_id).all()
    sitemap = next((read_page(p) for p in pages if p.kind == "sitemap"), None)
    if sitemap is None:
        raise ValueError(f"crawl run {run_id} has no sitemap snapshot")
    adapter = cfg.make_adapter(sitemap)
    out = ParsedCatalog()
    for p in sorted(pages, key=lambda p: p.url):
        try:
            html = read_page(p)
            if p.kind == "course":
                found = adapter.parse_courses(p.url, html)
                if not found:
                    out.empty_pages.append(p.url)
                for c in found:
                    out.courses[c.code] = c  # cross-listed courses appear on several pages: last write wins, identical content
            elif p.kind == "program":
                prog = adapter.parse_program(p.url, html)
                if prog is None or not (prog.rows or prog.blocks):
                    out.empty_pages.append(p.url)
                if prog is not None:
                    out.programs[prog.slug] = prog
        except Exception as e:
            out.errors.append({"url": p.url, "error": repr(e)[:300]})
    extra = {p.url: read_page(p) for p in pages if p.kind == "extra"}
    try:
        for prog in adapter.framework_programs(extra, out.courses):
            out.programs[prog.slug] = prog
    except Exception as e:
        out.errors.append({"url": "framework_programs", "error": repr(e)[:300]})
    return out
