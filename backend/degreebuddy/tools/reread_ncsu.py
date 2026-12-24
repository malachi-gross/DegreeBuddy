"""Read again the NC State programs whose required courses the first read missed, and write schools/ncsu/rereads.json (see rule_fixes.py there).

    python -m degreebuddy.tools.reread_ncsu --pages DIR      (DATABASE_URL: where the stored rules are; it is only read)

Pages are fetched from the catalog and kept in DIR; a page already there is not fetched again. Only programs marked low confidence are read."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from degreebuddy.api.catalog_page import download
from degreebuddy.core.rules import ProgramRequirements
from degreebuddy.db.models import CatalogEdition, Program, School
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.ingest.hashing import stable_hash
from degreebuddy.schools import get_school
from degreebuddy.schools.ncsu import hand_read, plan_grid


def reread(slug: str, blocks: list[dict], stored: dict) -> dict | None:
    if slug in hand_read.PAGES:
        return hand_read.PAGES[slug](plan_grid.lists_on_page(blocks))
    if not any(b["kind"] == "plan" and any(r["kind"] == "course" for r in b["rows"]) for b in blocks):
        return None
    nothing_read = all(s["root"]["type"] == "condition" for s in stored["sections"])
    return plan_grid.build(blocks, {"sections": []} if nothing_read else stored, hand_read.LISTS.get(slug), hand_read.ADVISED.get(slug, ()))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--pages", type=Path, required=True)
    a = ap.parse_args(argv)
    a.pages.mkdir(parents=True, exist_ok=True)
    cfg = get_school("ncsu")
    adapter = cfg.make_adapter("")
    out = {}
    with make_session_factory(make_engine())() as s:
        ed = s.query(CatalogEdition).join(School).filter(School.slug == "ncsu", CatalogEdition.label == cfg.catalog_year).one()
        for p in s.query(Program).filter_by(edition_id=ed.id).order_by(Program.slug):
            if p.rule is None or p.rule.confidence != "low":
                continue
            f = a.pages / f"{p.slug}.html"
            if not f.exists():
                f.write_text(download(p.url))
            raw = adapter.parse_program(p.url, f.read_text())
            rules = reread(p.slug, raw.blocks, p.rule.rules) if raw else None
            if rules:
                ProgramRequirements.model_validate(rules)
                out[p.slug] = {"for": stable_hash(p.rule.rules), "rules": rules}
            print("read again" if rules else "left alone", p.slug, flush=True)
    target = Path(plan_grid.__file__).with_name("rereads.json")
    target.write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in out.items()) + "\n}\n")
    print(len(out), "programs ->", target.name)


if __name__ == "__main__":
    main()
