from __future__ import annotations
from dataclasses import dataclass


@dataclass
class PlanOptions:
    regular_terms: int = 8            # most regular (non-summer) terms the plan may use, counted from the entry term
    summers: str = "avoid"            # "no" never | "avoid" only if it saves a regular term | "use" treat like any other term
    load: str = "balanced"            # "light" (cap 15) | "balanced" | "fast" (fewest terms, front-loaded)
    lock_planned: bool = True         # keep courses the student already placed; False re-plans them
    max_candidates_per_pool: int = 30
    time_limit_s: float = 15.0
    elective_credits: float = 3.0     # size of one "free elective" placeholder
    light_cap: float = 15.0

    def __post_init__(self):
        if self.summers not in ("no", "avoid", "use"): raise ValueError("summers must be no|avoid|use")
        if self.load not in ("light", "balanced", "fast"): raise ValueError("load must be light|balanced|fast")
        if not 1 <= self.regular_terms <= 20: raise ValueError("regular_terms out of range")
        self.time_limit_s = max(1.0, min(float(self.time_limit_s), 60.0))
