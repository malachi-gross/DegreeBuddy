"""python -m degreebuddy.ingest.cli <command> <school> [options]   (DATABASE_URL selects the database)"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from degreebuddy.core.fetch import PoliteFetcher
from degreebuddy.db.models import Base, CatalogEdition, CrawlRun
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.ingest import crawl as crawl_stage, diff as diff_stage, load, parse, publish, review, rules_stage
from degreebuddy.schools import get_school


def main(argv=None):
    ap = argparse.ArgumentParser(prog="degreebuddy-ingest")
    ap.add_argument("command", choices=["init-db", "crawl", "load", "rules", "review", "diff", "publish", "status"])
    ap.add_argument("school")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--cache-dir", default="data/http-cache")
    ap.add_argument("--run-id", type=int, help="crawl run to load (default: latest)")
    ap.add_argument("--edition", type=int, help="edition id for rules/review/diff/publish/status (default: the school's newest)")
    a = ap.parse_args(argv)
    cfg = get_school(a.school)
    engine = make_engine()
    Session = make_session_factory(engine)
    with Session() as s:
        if a.command == "init-db":
            Base.metadata.create_all(engine); print("tables created (use alembic upgrade head for managed databases)"); return
        if a.command == "crawl":
            fetcher = PoliteFetcher(Path(a.cache_dir) / cfg.slug, min_interval=cfg.crawl_interval_seconds)
            run = crawl_stage.crawl(s, cfg, fetcher, limit=a.limit, progress=lambda k, i, n: print(f"  {k} {i}/{n}", flush=True))
            print("crawl run", run.id, run.status, json.dumps(run.stats)[:400]); return
        run = s.get(CrawlRun, a.run_id) if a.run_id else s.query(CrawlRun).order_by(CrawlRun.id.desc()).first()
        if a.command == "load":
            parsed = parse.parse_run(s, cfg, run.id)
            ed, st = load.load_edition(s, cfg, parsed, run.id)
            print(f"edition {ed.id} ({ed.label}, {ed.status}):", st, f"| empty pages: {len(parsed.empty_pages)} parse errors: {len(parsed.errors)}"); return
        q = s.query(CatalogEdition).join(CatalogEdition.school).filter_by(slug=cfg.slug)
        ed = q.filter(CatalogEdition.id == a.edition).one_or_none() if a.edition else q.order_by(CatalogEdition.id.desc()).first()
        if ed is None:
            ap.error(f"no edition {a.edition} for {cfg.slug}")
        if a.command == "rules":
            from degreebuddy.ingest.parsers import AnthropicRuleParser
            failures: dict = {}
            st = rules_stage.parse_rules(s, ed, AnthropicRuleParser(), limit=a.limit, failures=failures)
            print(st, f"failures: {len(failures)}"); return
        if a.command == "review":
            print(review.evaluate_review(s, ed)); return
        if a.command == "diff":
            prev = s.query(CatalogEdition).filter(CatalogEdition.school_id == ed.school_id, CatalogEdition.id != ed.id).order_by(CatalogEdition.id.desc()).first()
            print(json.dumps(diff_stage.diff_editions(s, prev.id, ed.id), indent=1)[:4000] if prev else "no previous edition"); return
        if a.command == "publish":
            print(publish.publish_edition(s, ed.id).status); return
        if a.command == "status":
            print(ed.id, ed.label, ed.status, review.open_counts(s, ed.id))


if __name__ == "__main__":
    main()
