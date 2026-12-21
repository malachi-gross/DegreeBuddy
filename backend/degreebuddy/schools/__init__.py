"""School registry. The only place that knows which schools exist."""
from degreebuddy.schools.base import SchoolConfig


def _load() -> dict[str, SchoolConfig]:
    from degreebuddy.schools.unc.config import UNC
    from degreebuddy.schools.ncsu.config import NCSU
    from degreebuddy.schools.duke.config import DUKE
    return {c.slug: c for c in (UNC, NCSU, DUKE)}


def get_school(slug: str) -> SchoolConfig:
    reg = _load()
    if slug not in reg:
        raise KeyError(f"unknown school {slug!r}; known: {sorted(reg)}")
    return reg[slug]


def all_schools() -> list[SchoolConfig]:
    return list(_load().values())
