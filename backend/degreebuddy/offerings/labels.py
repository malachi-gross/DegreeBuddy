"""Offering labels as a pure function (ROADMAP section 5). No database, no network, no school names.

History is not a promise. The wording this module produces says what happened ("Ran in 5 of the last 5 falls"), never what will happen.

A term code is "2026-fall" or "2027-spring". `covered` is the list of terms for which we hold the school's FULL section list: a course
missing from an uncovered term tells us nothing, so only covered terms are counted. A label needs coverage in both seasons; without it the
label is None ("history incomplete") and nothing downstream restricts the course."""
from __future__ import annotations
import math
from dataclasses import dataclass

SEASONS = ("spring", "fall")           # calendar order inside a year
WINDOW = 5                             # "the last five falls / springs"
NEW_WITHIN = 3                         # "first seen within the last three fall or spring terms"
LABELS = ("no-recent-record", "new", "every-term", "fall", "spring", "rare", "sometimes")


def term_order(code: str) -> tuple[int, int]:
    """Sort key for "2026-fall": (2026, 1). Raises ValueError for anything else."""
    year, _, season = code.partition("-")
    if season not in SEASONS or not year.isdigit():
        raise ValueError(f"bad term code {code!r}; want like '2026-fall'")
    return int(year), SEASONS.index(season)


def season_of(code: str) -> str:
    term_order(code)
    return code.partition("-")[2]


@dataclass(frozen=True)
class OfferingPattern:
    course_code: str
    fall_count: int                    # falls (of the last `fall_window` covered) in which it ran
    spring_count: int
    fall_window: int                   # how many falls we could count, at most 5
    spring_window: int
    first_seen: str | None             # earliest covered term it ran
    last_seen: str | None
    label: str | None                  # one of LABELS, or None when history is incomplete
    terms: tuple[str, ...] = ()        # the covered terms in the window in which it ran

    def to_dict(self) -> dict:
        return {"course_code": self.course_code, "fall_count": self.fall_count, "spring_count": self.spring_count, "fall_window": self.fall_window,
                "spring_window": self.spring_window, "first_seen": self.first_seen, "last_seen": self.last_seen, "label": self.label, "terms": list(self.terms)}

    @classmethod
    def from_dict(cls, d: dict) -> "OfferingPattern":
        return cls(d["course_code"], d["fall_count"], d["spring_count"], d["fall_window"], d["spring_window"], d.get("first_seen"), d.get("last_seen"), d.get("label"), tuple(d.get("terms", ())))


def _high(count: int, n: int) -> bool:
    """4 of 5 or better; scaled when fewer terms are covered (3 of 3, 2 of 2)."""
    return n > 0 and count >= math.ceil(0.8 * n)


def _low(count: int, n: int) -> bool:
    """1 of 5 or fewer; scaled (0 of 3, 0 of 2)."""
    return n > 0 and count <= math.floor(0.2 * n)


def compute_pattern(course_code: str, offered: set[str] | frozenset[str], covered: list[str] | set[str]) -> OfferingPattern:
    """`offered`: terms (any, covered or not) in which a section of this course, under any of its codes, ran.
    `covered`: terms whose complete section list we hold. Terms after the newest covered term are never passed in; announced future
    terms are a separate fact (the schedule beats history) and are handled by the caller."""
    cov = sorted(set(covered), key=term_order)
    falls = [t for t in cov if season_of(t) == "fall"][-WINDOW:]
    springs = [t for t in cov if season_of(t) == "spring"][-WINDOW:]
    ran = {t for t in cov if t in offered}
    f_ct, s_ct = sum(t in ran for t in falls), sum(t in ran for t in springs)
    window = set(falls) | set(springs)
    in_window = sorted(ran & window, key=term_order)
    first = min(ran, key=term_order) if ran else None
    last = max(ran, key=term_order) if ran else None
    if not falls or not springs:
        label = None                                                # no history for one of the seasons: say nothing rather than guess
    elif f_ct == 0 and s_ct == 0:
        label = "no-recent-record"
    elif _is_new(first, cov):
        label = "new"
    elif _high(f_ct, len(falls)) and _high(s_ct, len(springs)):
        label = "every-term"
    elif _high(f_ct, len(falls)) and _low(s_ct, len(springs)):
        label = "fall"
    elif _high(s_ct, len(springs)) and _low(f_ct, len(falls)):
        label = "spring"
    elif len(in_window) <= 2:
        label = "rare"
    else:
        label = "sometimes"
    return OfferingPattern(course_code, f_ct, s_ct, len(falls), len(springs), first, last, label, tuple(in_window))


def _is_new(first: str | None, covered_sorted: list[str]) -> bool:
    """First seen within the last three fall-or-spring terms, and we had covered terms before that (otherwise it is just where our data starts)."""
    if first is None:
        return False
    recent = covered_sorted[-NEW_WITHIN:]
    return first in recent and any(term_order(t) < term_order(first) for t in covered_sorted)


def _n(count: int, window: int, noun: str) -> str:
    return f"{count} of the last {window} {noun}" if window > 1 else f"{count} of the last {noun[:-1]}"


def describe(p: OfferingPattern) -> str | None:
    """History, worded as history. None when we have nothing honest to say."""
    if p.label is None:
        return None
    if p.label == "no-recent-record":
        return f"No sections found in the last {p.fall_window} falls or {p.spring_window} springs we checked"
    if p.label == "new":
        return f"First ran in {term_name(p.first_seen)}; not enough history yet to say how often it runs"
    parts = []
    if p.fall_count or p.label in ("every-term", "fall", "sometimes"):
        parts.append(f"Ran in {_n(p.fall_count, p.fall_window, 'falls')}")
    if p.spring_count or p.label in ("every-term", "spring", "sometimes"):
        parts.append(f"{_n(p.spring_count, p.spring_window, 'springs')}" if parts else f"Ran in {_n(p.spring_count, p.spring_window, 'springs')}")
    return " and ".join(parts) if parts else None


def term_name(code: str | None) -> str:
    if not code:
        return ""
    y, _, s = code.partition("-")
    return f"{s.capitalize()} {y}"
