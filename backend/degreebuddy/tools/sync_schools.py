"""Refresh each school's stored pack (School.config) from schools/*/config.py.   python -m degreebuddy.tools.sync_schools [--dry-run]

The pack is copied into the database when a catalog is crawled, so editing a config file changes nothing on the site until this runs.
DATABASE_URL selects the database."""
from __future__ import annotations
import argparse
from degreebuddy.db.models import School
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.schools import all_schools


def sync(session, dry_run: bool = False) -> dict[str, list[str]]:
    """Update every known school that already exists in the database; returns {slug: [config keys that changed]}.
    Schools not in the database are left alone (they are created by their first crawl)."""
    changed: dict[str, list[str]] = {}
    for cfg in all_schools():
        school = session.query(School).filter_by(slug=cfg.slug).one_or_none()
        if school is None:
            continue
        new, old = cfg.snapshot(), dict(school.config or {})
        keys = sorted(k for k in set(new) | set(old) if new.get(k) != old.get(k))
        if school.name != cfg.name:
            keys.append("name")
        if keys:
            changed[cfg.slug] = keys
            if not dry_run:
                school.name, school.config = cfg.name, new
    if not dry_run:
        session.commit()
    return changed


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dry-run", action="store_true", help="show what would change, write nothing")
    args = ap.parse_args()
    with make_session_factory(make_engine())() as s:
        changed = sync(s, args.dry_run)
    if not changed:
        print("every school pack is already up to date")
    for slug, keys in changed.items():
        print(f"{slug}: {'would update' if args.dry_run else 'updated'} {', '.join(keys)}")


if __name__ == "__main__":
    main()
