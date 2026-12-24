"""Academic calendar, school-agnostic. A school declares the terms of one academic year as plain data; a student's entry term can
be any of them. Terms are numbered 0, 1, 2... from the entry term through EVERY term of the pattern (optional ones included),
so ordinals stay comparable no matter which optional terms a student actually uses."""
from __future__ import annotations
import re
from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class TermSpec:
    name: str                    # "fall", "spring", "summer", "winter"
    offset: int = 0              # calendar year = academic-year start + offset (fall 0, spring 1)
    optional: bool = False       # students may skip it (summer)
    credit_min: float = 12.0     # usual full-time floor; only a hint
    credit_max: float = 18.0     # above this the planner warns
    kind: str = "regular"        # regular | summer  (anything not regular is treated as an extra term)
    start_month: int | None = None   # month classes begin; None = the usual month for a term of this name

    @classmethod
    def from_dict(cls, d: dict) -> "TermSpec":
        return cls(str(d["name"]).lower(), int(d.get("offset", 0)), bool(d.get("optional", False)), float(d.get("credit_min", 12)),
                   float(d.get("credit_max", 18)), str(d.get("kind", "summer" if d.get("optional") else "regular")), int(d["start_month"]) if d.get("start_month") else None)

    def to_dict(self) -> dict:
        return {"name": self.name, "offset": self.offset, "optional": self.optional, "credit_min": self.credit_min, "credit_max": self.credit_max, "kind": self.kind}


_START_MONTH = {"winter": 1, "spring": 1, "summer": 5, "fall": 8}

# A typical semester school; a school overrides this in its config.
DEFAULT_TERMS = (TermSpec("fall", 0, False, 12, 18), TermSpec("spring", 1, False, 12, 18), TermSpec("summer", 1, True, 0, 9, "summer"))
COHORT_RE = re.compile(r"^(\d{4})-([a-z]+)$")


@dataclass(frozen=True)
class TermSlot:
    ordinal: int
    year: int                    # calendar year this term falls in
    spec: TermSpec

    @property
    def key(self) -> str:        # "2026-fall": the same format cohorts and graduation terms use
        return f"{self.year}-{self.spec.name}"

    @property
    def label(self) -> str:
        return f"{self.spec.name.capitalize()} {self.year}"

    def open_on(self, today: date) -> bool:
        """Can a student still join this term? Until the end of the month its classes begin; after that a plan may not add courses to it."""
        month = self.spec.start_month or _START_MONTH.get(self.spec.name, 1)
        return (today.year, today.month) <= (self.year, month)

    def to_dict(self) -> dict:
        return {"ordinal": self.ordinal, "key": self.key, "label": self.label, "name": self.spec.name, "year": self.year, "kind": self.spec.kind,
                "optional": self.spec.optional, "credit_min": self.spec.credit_min, "credit_max": self.spec.credit_max}


class Calendar:
    def __init__(self, specs: tuple[TermSpec, ...], entry_year: int, entry_season: str):
        names = [s.name for s in specs]
        if entry_season not in names:
            raise ValueError(f"unknown season {entry_season!r}; this school has {names}")
        if not any(not s.optional for s in specs):
            raise ValueError("a calendar needs at least one non-optional term")
        self.specs = tuple(specs)
        self._idx = names.index(entry_season)
        self._ay = entry_year - specs[self._idx].offset          # academic-year start

    @classmethod
    def from_cohort(cls, specs: tuple[TermSpec, ...], cohort: str | None) -> "Calendar | None":
        m = COHORT_RE.match(cohort or "")
        if not m:
            return None
        try:
            return cls(specs, int(m.group(1)), m.group(2))
        except ValueError:
            return None

    def slot(self, ordinal: int) -> TermSlot:
        if ordinal < 0:
            raise ValueError("ordinals start at 0")
        n = len(self.specs)
        pos = self._idx + ordinal
        spec = self.specs[pos % n]
        return TermSlot(ordinal, self._ay + pos // n + spec.offset, spec)

    def slots(self, count: int) -> list[TermSlot]:
        return [self.slot(i) for i in range(count)]

    def regular_horizon(self, regular_terms: int) -> int:
        """Number of ordinals needed to include `regular_terms` non-optional terms."""
        seen, i = 0, 0
        while seen < regular_terms:
            seen += not self.slot(i).spec.optional
            i += 1
        return i
