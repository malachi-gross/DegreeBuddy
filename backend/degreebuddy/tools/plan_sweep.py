"""Plan every program that has rules (empty student record) and report which ones the auto-planner cannot handle.

    DATABASE_URL=... python -m degreebuddy.tools.plan_sweep [--school unc] [--cohort 2027-fall] [--terms 8] [--today 2026-12-23] [--json out.json] [slug ...]

Each program is planned together with the school's general-education framework(s), the way students track them (--no-gen-ed to turn that off).
Exit status is 1 if any program is infeasible, fails verification, crashes, takes longer than --slow seconds (default 10), or the plan breaks
the validity invariant: no scheduled course may earn no credit (over a cap), no maximum in a limit constraint may be exceeded (ROADMAP Phase 1), and
no audit may be at 0% (a plan of nothing but free electives breaks no rule, so it used to count as fine). Since the new-student test of
23 December 2026 a plan also fails if it uses a term that is over (--today), schedules a course nobody can register for, puts a first-year
requirement too late, or shows a student 100% while credits are short or something is left to confirm.
Run it after loading new program rules: it found every planner bug fixed so far.
"""
from __future__ import annotations
import argparse
import json
import sys
import time
from datetime import date
from sqlalchemy import select
from degreebuddy.api.student_routes import engine_config
from degreebuddy.core.rules import CourseNode, walk
from degreebuddy.db.models import CatalogEdition, School
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.engine import CatalogView, Enrollment, StudentProfile, StudentRecord, audit_programs
from degreebuddy.engine.audit import for_student
from degreebuddy.engine.evaluate import LATE
from degreebuddy.planner import PlanOptions, generate_plan
from degreebuddy.planner.quality import plan_quality, summarize


def invalid(cat, result, progs, cohort, quality: dict | None = None) -> list[str]:
    """The validity invariant: audit the generated plan and report anything the audit rejects. If `quality` is a dict, it is filled with plan_quality numbers."""
    problems = []
    student = StudentRecord([Enrollment(i.code, i.term, "planned") for i in result.items if i.code], StudentProfile(cohort=cohort, programs=set(progs)))
    audits, no_credit = audit_programs(cat, student, progs)
    if quality is not None:
        quality.update(plan_quality(cat, result.items, progs, {c for a in audits for c in a.counted_codes}))
    problems += [f"{n['code']} earns no credit ({n['why']})" for n in no_credit]
    for a in audits:
        if a.percent == 0 and any(x.result.weight for x in a.sections):
            problems.append(f"{a.slug}: the plan meets none of its requirements")
        problems += [f"{a.slug}: limit broken: {c['text'][:60]}" for c in a.constraints if any(l.get("over_max") for l in c.get("limits", []))]
    problems += _unusable(cat, result, progs) + [p for a in audits for p in _late(a)]
    for a in (for_student(cat, a.to_dict()) for a in audits):
        if a["percent"] == 100 and (a["credits_short"] or a["to_confirm"]):
            problems.append(f"{a['slug']}: shows 100% with " + (f"{a['credits_short']:g} credits short" if a["credits_short"] else f"{', '.join(a['to_confirm'])} unconfirmed"))
    return problems


def _unusable(cat, result, progs) -> list[str]:
    """Courses in a term that is over, credit by exam, and courses that need permission although no requirement names them and no note says so."""
    named = {cat.rep(c) for s in progs if cat.programs[s].rules for sec in cat.programs[s].rules.sections for n in walk(sec.root) if isinstance(n, CourseNode) for c in (n.code, *n.aliases, *n.formerly)}
    out = []
    for i in (i for i in result.items if i.code):
        kind = (getattr(cat.info(i.code), "restriction", None) or ("",))[0]
        if result.first_term is not None and i.term < result.first_term:
            out.append(f"{i.code} is planned in a term that is over")
        if kind == "exam":
            out.append(f"{i.code} is credit by exam, not a class")
        elif kind == "permission" and cat.rep(i.code) not in named and not i.flags:
            out.append(f"{i.code} needs permission, and nothing requires it")
    return out


def _late(audit) -> list[str]:
    def nodes(r):
        yield r
        for c in r.children:
            yield from nodes(c)
    return [f"{audit.slug}: {n.label or n.text}: {x}" for s in audit.sections for n in nodes(s.result) for x in n.notes if LATE in x]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--school", default="unc")
    ap.add_argument("--cohort", default="2027-fall")
    ap.add_argument("--terms", type=int, default=8)
    ap.add_argument("--today", type=date.fromisoformat, default=date.today(), help="plan as if it were this day; terms that are over are left alone")
    ap.add_argument("--slow", type=float, default=10.0)
    ap.add_argument("--json")
    ap.add_argument("--no-gen-ed", action="store_true")
    ap.add_argument("--quality", action="store_true", help="also measure how good each plan is (planner/quality.py) and print the averages")
    ap.add_argument("--sample", type=int, help="plan only N programs, chosen the same way every run (for comparing planner changes)")
    a = ap.parse_args(argv)
    rows = []
    with make_session_factory(make_engine())() as s:
        school = s.scalars(select(School).where(School.slug == a.school)).one()
        ed = s.scalars(select(CatalogEdition).where(CatalogEdition.school_id == school.id).order_by(CatalogEdition.label.desc(), CatalogEdition.id.desc())).first()
        cat = CatalogView.from_db(s, ed.id, engine_config(school))    # the school's own calendar, credit limits and degree total
        gen_ed = [] if a.no_gen_ed else sorted(g for g, p in cat.programs.items() if p.kind == "gen_ed" and p.rules is not None)
        todo = [(slug, p) for slug, p in sorted(cat.programs.items()) if not (p.rules is None or p.kind == "gen_ed" or (a.slugs and slug not in a.slugs))]
        if a.sample:
            import random
            todo = sorted(random.Random(7).sample(todo, min(a.sample, len(todo))))
        for slug, p in todo:
            t = time.time()
            try:
                progs = [slug, *gen_ed]
                r = generate_plan(cat, StudentRecord([], StudentProfile(cohort=a.cohort, programs=set(progs))), progs, PlanOptions(regular_terms=a.terms, today=a.today))
                q: dict | None = {} if a.quality and r.status in ("ok", "verified_with_gaps") else None
                row = {"slug": slug, "status": r.status, "message": r.message[:200], "skipped": [x["code"] for x in r.skipped], "invalid": invalid(cat, r, progs, a.cohort, q)}
                if q:
                    row["quality"] = q
            except Exception as e:  # noqa: BLE001
                row = {"slug": slug, "status": "crash", "message": f"{type(e).__name__}: {e}"[:200], "skipped": [], "invalid": []}
            row["seconds"] = round(time.time() - t, 1)
            rows.append(row)
            flag = "" if row["status"] in ("ok", "verified_with_gaps") and row["seconds"] <= a.slow and not row["invalid"] else "  <-- check"
            if row["invalid"]:
                flag += "  INVALID: " + "; ".join(row["invalid"])[:160]
            print(f"{slug:62s} {row['status']:20s} {row['seconds']:5.1f}s{flag}", flush=True)
    if a.json:
        json.dump(rows, open(a.json, "w"), indent=1)
    bad = [r for r in rows if r["status"] not in ("ok", "verified_with_gaps") or r["seconds"] > a.slow or r["invalid"]]
    print(f"\n{len(rows)} programs; {len(rows) - len(bad)} fine; {len(bad)} need attention")
    qs = [r["quality"] for r in rows if r.get("quality")]
    if qs:
        print("quality (mean over", len(qs), "plans):", json.dumps(summarize(qs)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
