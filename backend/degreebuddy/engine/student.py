"""A student's record as the engine sees it: enrollments (done / in progress / planned) plus a profile."""
from __future__ import annotations
from dataclasses import dataclass, field


@dataclass
class Override:
    """The student's own claim about one planned course's requisites. DegreeBuddy does not verify it."""
    confirmed: tuple[str, ...] = ()                          # texts of conditions the student confirms (e.g. "Permission of instructor")
    substitutes: tuple[tuple[str, str | None], ...] = ()     # (required course, course taken instead; None = the department accepted something else)
    dismissed: bool = False                                  # hide every requisite warning for this course
    note: str | None = None

    def is_set(self) -> bool:
        return bool(self.confirmed or self.substitutes or self.dismissed)

    def to_dict(self) -> dict:
        return {"confirmed": list(self.confirmed), "substitutes": [{"need": a, "taken": b} for a, b in self.substitutes], "dismissed": self.dismissed, "note": self.note}


@dataclass
class Enrollment:
    code: str
    term: int                      # ordinal: -1 = before college (transfer/AP), 0 = first term, 1 = second, ...
    status: str = "planned"        # completed | in_progress | planned
    grade: str | None = None
    credits: float | None = None   # actual credits if different from the catalog default (variable-credit courses)
    source: str = "resident"       # resident | transfer | ap | by_exam | other
    override: Override | None = None
    grade_floor: str | None = None   # the student's word that they earned at least this grade (used only while `grade` is blank)


@dataclass
class StudentProfile:
    gpa: float | None = None
    standing: str | None = None
    programs: set[str] = field(default_factory=set)          # declared program slugs
    degree_type: str | None = None                            # "B.A." / "B.S." ...
    cohort: str | None = None                                 # entry term "2025-fall"
    graduation_term: str | None = None                        # "2029-spring"
    waivers: set[str] = field(default_factory=set)            # condition texts/kinds a human has confirmed ("permission of instructor")
    assertions: set[str] = field(default_factory=set)         # self/advisor-declared facts ("varsity athlete")


@dataclass
class TermInfo:
    label: str = ""
    kind: str = "regular"          # regular | summer (any non-regular term)
    credit_min: float | None = None
    credit_max: float | None = None


@dataclass
class StudentRecord:
    enrollments: list[Enrollment] = field(default_factory=list)
    profile: StudentProfile = field(default_factory=StudentProfile)
    terms: dict[int, TermInfo] = field(default_factory=dict)
    unassigned_credits: float = 0.0   # credits planned but not tied to a catalog course yet (e.g. "free elective" placeholders)
