"""School registry. The only place that knows which schools exist."""
from pathfinder.schools.base import SchoolConfig


def _load() -> dict[str, SchoolConfig]:
    from pathfinder.schools.unc.config import UNC
    from pathfinder.schools.ncsu.config import NCSU
    return {c.slug: c for c in (UNC, NCSU)}


def get_school(slug: str) -> SchoolConfig:
    reg = _load()
    if slug not in reg:
        raise KeyError(f"unknown school {slug!r}; known: {sorted(reg)}")
    return reg[slug]


def all_schools() -> list[SchoolConfig]:
    return list(_load().values())
