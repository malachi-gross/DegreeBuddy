"""Load schedule data from a JSON file into offering history.   python -m degreebuddy.tools.load_offerings --school unc FILE [--announced] [--partial]

FILE is {"2025-fall": [ {SectionRow fields...}, ... ], ...} or {"terms": {...}, "announced": ["2027-spring"]} (what `read_history` writes). A term in the file is stored as that term's COMPLETE schedule unless
--partial is given (then it is kept but does not count as evidence that a missing course did not run). --announced marks coming terms.
Reads nothing from the network: the file can come from a registrar export, a hand-checked copy, or a school reader when one exists.
DATABASE_URL selects the database."""
from __future__ import annotations
import argparse, json
from pathlib import Path
from degreebuddy.core.model import SectionRow
from degreebuddy.db.models import CatalogEdition, Course, School
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.offerings.store import recompute_patterns, store_term


def load_data(session, school: School, data: dict, *, announced: bool = False, partial: bool = False) -> dict[str, int]:
    """`data` is {term: rows} or {"terms": {term: rows}, "announced": [term, ...]}; the second form lets one file mix past and coming terms."""
    terms = data["terms"] if isinstance(data.get("terms"), dict) else data
    coming = set(data.get("announced", [])) if isinstance(data.get("terms"), dict) else set()
    out = {}
    for term, rows in terms.items():
        kind = "announced" if (announced or term in coming) else "past"
        store_term(session, school, term, [SectionRow(**r) for r in rows], source="file", kind=kind, complete=not partial)
        out[term] = len(rows)
    codes = {c for (c,) in session.query(Course.code).join(CatalogEdition, Course.edition_id == CatalogEdition.id).filter(CatalogEdition.school_id == school.id)}
    recompute_patterns(session, school, codes)
    session.commit()
    return out


def load_file(session, school: School, path: Path, *, announced: bool = False, partial: bool = False) -> dict[str, int]:
    return load_data(session, school, json.loads(path.read_text()), announced=announced, partial=partial)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--school", required=True)
    ap.add_argument("file", type=Path)
    ap.add_argument("--announced", action="store_true")
    ap.add_argument("--partial", action="store_true")
    a = ap.parse_args()
    with make_session_factory(make_engine())() as s:
        school = s.query(School).filter_by(slug=a.school).one()
        for term, n in load_file(s, school, a.file, announced=a.announced, partial=a.partial).items():
            print(f"{term}: {n} sections")


if __name__ == "__main__":
    main()
