"""Read a school's public schedule history through its pack and write a sections file, or store it.
   python -m degreebuddy.tools.read_history --school unc  --out unc_sections.json       read, write a file
   python -m degreebuddy.tools.read_history --school ncsu --load                        read and store into DATABASE_URL

A file is loaded later with:  python -m degreebuddy.tools.load_offerings --school unc unc_sections.json
Public pages only, one request about every 1.2 s. Nothing is stored for a term unless every part of it was read (a partial term looks like
a complete schedule that is missing courses). `--terms 2026-fall,2027-spring` limits a run; `--subjects` is not offered on purpose."""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path
from degreebuddy.schools import get_school


def read(source, terms: list[str] | None, progress=print) -> tuple[dict[str, list[dict]], list[str], dict[str, str]]:
    """({term: rows}, announced terms, {term: error}) for every term that could be read in full."""
    out, errors = {}, {}
    announced = []
    for t in terms or source.terms():
        try:
            rows = source.fetch_sections(t)
        except Exception as e:                           # noqa: BLE001  one bad term must not hide the others
            errors[t] = str(e)
            progress(f"{t}: FAILED ({str(e)[:150]})")
            continue
        out[t] = [r.model_dump() for r in rows]
        if getattr(source, "is_announced", lambda _t: False)(t):
            announced.append(t)
        progress(f"{t}: {len(rows)} sections{' (announced)' if t in announced else ''}")
    return out, announced, errors


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--school", required=True)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--load", action="store_true")
    ap.add_argument("--terms", help="comma-separated term codes, like 2026-fall")
    a = ap.parse_args()
    if not a.out and not a.load:
        ap.error("give --out FILE and/or --load")
    cfg = get_school(a.school)
    if cfg.make_history_source is None:
        sys.exit(f"{cfg.name} has no history reader yet")
    source = cfg.make_history_source()
    source._progress = lambda *x: print("\r" + " ".join(str(i) for i in x) + "   ", end="", file=sys.stderr, flush=True)
    data, announced, errors = read(source, a.terms.split(",") if a.terms else None)
    print(file=sys.stderr)
    if a.out:
        a.out.write_text(json.dumps({"terms": data, "announced": announced}))
        print(f"wrote {a.out}")
    if a.load:
        from degreebuddy.db.models import School
        from degreebuddy.db.session import make_engine, make_session_factory
        from degreebuddy.tools.load_offerings import load_data
        with make_session_factory(make_engine())() as s:
            print(load_data(s, s.query(School).filter_by(slug=a.school).one(), {"terms": data, "announced": announced}))
    if errors:
        sys.exit(f"{len(errors)} term(s) not read: {', '.join(errors)}")


if __name__ == "__main__":
    main()
