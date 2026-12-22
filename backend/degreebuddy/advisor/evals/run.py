"""Run the scenarios against a real model and report what broke.

    ANTHROPIC_API_KEY=... DATABASE_URL=... DEGREEBUDDY_ALLOW_DRAFT=1 python -m degreebuddy.advisor.evals.run --edition 1 [--only "next term"]

Needs the catalog in the database (the same one the app uses) and an API key; it costs real tokens. Prints each answer with its
cards, then the invariant failures from checks.py and the scenario's own expectations."""
from __future__ import annotations
import argparse
import sys
from degreebuddy.advisor.agent import run_turn
from degreebuddy.advisor.context import PlanState
from degreebuddy.advisor.evals.checks import check_turn
from degreebuddy.advisor.evals.scenarios import SCENARIOS
from degreebuddy.advisor.tools import ToolBox
from degreebuddy.api.advisor_routes import MODEL, default_client
from degreebuddy.api.student_routes import CatalogCache
from degreebuddy.db.session import make_engine, make_session_factory


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--edition", type=int, required=True)
    ap.add_argument("--only", default="")
    a = ap.parse_args(argv)
    client = default_client()
    if client is None:
        print("ANTHROPIC_API_KEY is not set", file=sys.stderr)
        return 2
    factory, cache = make_session_factory(make_engine()), CatalogCache()

    def get_cat(i):
        with factory() as s:
            return cache.get(s, i), "catalog"

    failures = 0
    for sc in SCENARIOS:
        if a.only and a.only.lower() not in sc["name"].lower():
            continue
        state = PlanState.model_validate({"edition_id": a.edition, "student": {"enrollments": sc["plan"], "profile": {"cohort": sc["cohort"], "programs": sc["programs"]}}})
        tb = ToolBox(get_cat, lambda st=state: st)
        events = list(run_turn(client, tb, [{"role": "user", "content": sc["ask"]}], model=MODEL, school="the school"))
        cat = get_cat(a.edition)[0]
        problems = check_turn(events, known_code=lambda c: cat.info(c) is not None, plan_codes={e["code"] for e in sc["plan"]})
        kinds = [e["card"]["type"] for e in events if e["type"] == "card"]
        problems += [f"missing {k} card" for k in sc.get("expect_cards", []) if k not in kinds]
        problems += [f"unexpected {k} card" for k in sc.get("forbid_cards", []) if k in kinds]
        tools = sum(1 for e in events if e["type"] == "status" and e.get("tool"))
        print(f"\n=== {sc['name']}  [{', '.join(kinds) or 'no cards'}; {tools} tool calls]")
        print("".join(e.get("text", "") for e in events if e["type"] == "text").strip())
        for p in problems:
            print("  FAIL:", p)
        failures += bool(problems)
    print(f"\n{failures} scenario(s) with problems")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
