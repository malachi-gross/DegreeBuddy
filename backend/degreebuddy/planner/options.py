from __future__ import annotations
from dataclasses import dataclass
from datetime import date


@dataclass
class PlanOptions:
    regular_terms: int = 8            # most regular (non-summer) terms the plan may use, counted from the entry term
    summers: str = "avoid"            # "no" never | "avoid" only if it saves a regular term | "use" treat like any other term
    load: str = "balanced"            # "light" (cap 15) | "balanced" | "fast" (fewest terms, front-loaded)
    lock_planned: bool = True         # keep courses the student already placed; False re-plans them
    move: tuple = ()                  # planned courses to keep in the plan but place again, wherever they fit (the student asked us to fix them)
    max_candidates_per_pool: int = 30
    time_limit_s: float = 15.0
    elective_credits: float | None = None   # size of one "free elective" placeholder; None = the school's setting
    light_cap: float | None = None          # None = the school's setting
    max_credits: float | None = None  # student cap for every regular term (never below the term's own minimum)
    light_seasons: tuple = ()         # term names (e.g. "spring") that get the light cap
    today: date | None = None         # courses are only added to terms a student can still join on this day; None = every term from entry (tests, "what if" plans)
    use_offerings: bool = True        # follow offering history when the school has any (no-record courses out, seasonal courses in season, rare ones avoided)

    def __post_init__(self):
        if self.summers not in ("no", "avoid", "use"): raise ValueError("summers must be no|avoid|use")
        if self.load not in ("light", "balanced", "fast"): raise ValueError("load must be light|balanced|fast")
        if self.max_credits is not None and not 1 <= self.max_credits <= 24: raise ValueError("max_credits must be between 1 and 24")
        self.light_seasons = tuple(str(x).lower() for x in self.light_seasons)
        if not 1 <= self.regular_terms <= 20: raise ValueError("regular_terms out of range")
        self.time_limit_s = max(1.0, min(float(self.time_limit_s), 60.0))
