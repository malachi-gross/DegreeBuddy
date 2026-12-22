"""Load an earlier UNC catalog year (draft edition).   python -m degreebuddy.tools.load_unc_archive 2025-26 [--limit N]

The archived pages live under catalog.unc.edu/archives/, which robots.txt disallows for crawlers. The person running this
project reports having the site owner's confirmation to fetch them (details not recorded here), so this tool, and only this
tool, exempts that one path prefix. Same polite fetcher otherwise: identified, 1.2 s apart, cached on disk, never refetching a 200.
DATABASE_URL selects the database."""
from __future__ import annotations
import argparse
import dataclasses
import json
from pathlib import Path
from degreebuddy.core.fetch import PoliteFetcher
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.ingest import crawl as crawl_stage, load, parse
from degreebuddy.schools import get_school
from degreebuddy.schools.unc.adapter import UNCArchiveAdapter

ALLOWED = ("2023-24", "2024-25", "2025-26")


def archive_config(label: str):
    unc = get_school("unc")
    y = int(label[:4])
    return dataclasses.replace(unc, catalog_year=label, sitemap_url=f"https://catalog.unc.edu/archives/{y}-{y + 1}/sitemap.xml",
                               make_adapter=lambda xml: UNCArchiveAdapter(xml, label))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("label", choices=ALLOWED)
    ap.add_argument("--limit", type=int)
    ap.add_argument("--cache-dir", default="data/http-cache")
    a = ap.parse_args(argv)
    cfg = archive_config(a.label)
    fetcher = PoliteFetcher(Path(a.cache_dir) / f"unc-{a.label}", min_interval=cfg.crawl_interval_seconds, robots_exempt_prefixes=("/archives/",))
    Session = make_session_factory(make_engine())
    with Session() as s:
        run = crawl_stage.crawl(s, cfg, fetcher, limit=a.limit, progress=lambda k, i, n: print(f"  {k} {i}/{n}", flush=True))
        print("crawl run", run.id, run.status, json.dumps(run.stats)[:500], flush=True)
        if run.status == "failed":
            return
        parsed = parse.parse_run(s, cfg, run.id)
        ed, st = load.load_edition(s, cfg, parsed, run.id)
        crawl_stage.get_or_create_school(s, get_school("unc"))      # put the school's own config snapshot back
        s.commit()
        print(f"edition {ed.id} ({ed.label}, {ed.status}):", st, f"| empty pages: {len(parsed.empty_pages)} parse errors: {len(parsed.errors)}")


if __name__ == "__main__":
    main()
