"""Plan every program that has rules (empty student record) and report which ones the auto-planner cannot handle.

    DATABASE_URL=... python -m degreebuddy.tools.plan_sweep [--school unc] [--cohort 2027-fall] [--terms 8] [--json out.json] [slug ...]

Exit status is 1 if any program is infeasible, fails verification, crashes or takes longer than --slow seconds (default 10).
Run it after loading new program rules: it found every planner bug fixed so far.
"""
from __future__ import annotations
import argparse
import json
import sys
import time
from sqlalchemy import select
from degreebuddy.db.models import CatalogEdition, School
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.engine import CatalogView, StudentProfile, StudentRecord
from degreebuddy.engine.config import EngineConfig
from degreebuddy.planner import PlanOptions, generate_plan


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--school", default="unc")
    ap.add_argument("--cohort", default="2027-fall")
    ap.add_argument("--terms", type=int, default=8)
    ap.add_argument("--slow", type=float, default=10.0)
    ap.add_argument("--json")
    a = ap.parse_args(argv)
    rows = []
    with make_session_factory(make_engine())() as s:
        school = s.scalars(select(School).where(School.slug == a.school)).one()
        ed = s.scalars(select(CatalogEdition).where(CatalogEdition.school_id == school.id).order_by(CatalogEdition.id.desc())).first()
        cat = CatalogView.from_db(s, ed.id, EngineConfig.from_dict(school.config.get("engine")))    # the school's own calendar, credit limits and degree total
        for slug, p in sorted(cat.programs.items()):
            if p.rules is None or p.kind == "gen_ed" or (a.slugs and slug not in a.slugs):
                continue
            t = time.time()
            try:
                r = generate_plan(cat, StudentRecord([], StudentProfile(cohort=a.cohort, programs={slug})), [slug], PlanOptions(regular_terms=a.terms))
                row = {"slug": slug, "status": r.status, "message": r.message[:200], "skipped": [x["code"] for x in r.skipped]}
            except Exception as e:  # noqa: BLE001
                row = {"slug": slug, "status": "crash", "message": f"{type(e).__name__}: {e}"[:200], "skipped": []}
            row["seconds"] = round(time.time() - t, 1)
            rows.append(row)
            flag = "" if row["status"] in ("ok", "verified_with_gaps") and row["seconds"] <= a.slow else "  <-- check"
            print(f"{slug:62s} {row['status']:20s} {row['seconds']:5.1f}s{flag}", flush=True)
    if a.json:
        json.dump(rows, open(a.json, "w"), indent=1)
    bad = [r for r in rows if r["status"] not in ("ok", "verified_with_gaps") or r["seconds"] > a.slow]
    print(f"\n{len(rows)} programs; {len(rows) - len(bad)} fine; {len(bad)} need attention")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
