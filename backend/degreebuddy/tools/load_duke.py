"""Load Duke's fetched catalog JSON into a DRAFT edition.   python -m degreebuddy.tools.load_duke [--fetch]

The raw JSON lives in spike/data/duke (gitignored). --fetch refreshes it from the bulletin's data service first
(about 20 requests, 1.2 s apart, cached). DATABASE_URL selects the database."""
from __future__ import annotations
import argparse, json
from pathlib import Path
from degreebuddy.db.models import Base
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.ingest import load
from degreebuddy.ingest.parse import ParsedCatalog
from degreebuddy.schools import get_school
from degreebuddy.schools.duke import adapter as duke

DATA = Path(__file__).resolve().parents[3] / "spike" / "data" / "duke"
HOST = "undergraduate.bulletins.duke.edu"


def fetch() -> None:
    from degreebuddy.platforms.coursedog import Coursedog
    cd = Coursedog(HOST, DATA / "raw")
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "courses.json").write_text(json.dumps(cd.all_courses()))
    (DATA / "programs.json").write_text(json.dumps(cd.all_programs()))
    (DATA / "catalog_pages.json").write_text(json.dumps(cd._call("GET", f"/ca/{cd.school}/catalogPages/{cd.catalog['id']}", {})))


def build() -> ParsedCatalog:
    out = ParsedCatalog()
    for d in json.loads((DATA / "courses.json").read_text()):
        c = duke.course_from_json(d)
        if c:
            out.courses[c.code] = c
    records = {p["code"]: p for p in json.loads((DATA / "programs.json").read_text())}
    pages = json.loads((DATA / "catalog_pages.json").read_text())
    for page in pages.values():
        m = duke.PROGRAM_TITLE.match((page.get("name") or "").strip())
        if not m:
            continue
        rec = records.get(m.group("code"))
        if rec is not None and rec.get("status") != "Active":
            continue
        p = duke.program_from_page(page, rec)
        if p:
            out.programs[p.slug] = p
        else:
            out.empty_pages.append(page.get("name", ""))
    for p in duke.framework_from_pages(pages, out.courses):
        out.programs[p.slug] = p
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    if a.fetch:
        fetch()
    parsed = build()
    print(f"courses {len(parsed.courses)}, programs {len(parsed.programs)}, empty pages {len(parsed.empty_pages)}")
    if a.dry_run:
        return
    cfg = get_school("duke")
    engine = make_engine(); Session = make_session_factory(engine)
    with Session() as s:
        ed, st = load.load_edition(s, cfg, parsed)
        print(f"edition {ed.id} ({ed.label}, {ed.status}):", st)


if __name__ == "__main__":
    main()
