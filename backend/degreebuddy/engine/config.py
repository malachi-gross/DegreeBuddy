from __future__ import annotations
from dataclasses import dataclass, field
from degreebuddy.core.terms import DEFAULT_TERMS, TermSpec

DEFAULT_POINTS = {"A": 4.0, "A-": 3.7, "B+": 3.3, "B": 3.0, "B-": 2.7, "C+": 2.3, "C": 2.0, "C-": 1.7, "D+": 1.3, "D": 1.0, "D-": 0.7, "F": 0.0}


@dataclass(frozen=True)
class EngineConfig:
    """Everything the engine needs to know about a school, as plain data (the engine never imports a school)."""
    grade_points: dict = field(default_factory=lambda: dict(DEFAULT_POINTS))
    pass_only_grades: frozenset = frozenset({"P", "S", "CR", "PA"})      # satisfy completion but carry no letter value
    honors_suffix: str | None = None                                       # "H": 'XXXX 110H' counts as 'XXXX 110' and vice versa
    term_credit_limits: tuple[float, float] = (12.0, 18.0)                 # warn outside this range in regular terms
    evaluable_condition_kinds: frozenset = frozenset({"gpa", "residency"})
    default_course_credits: float = 3.0
    terms: tuple[TermSpec, ...] = DEFAULT_TERMS                            # the academic-year pattern (any school)
    degree_credits: float | None = None                                    # total credits to graduate (planner fills the gap with free electives)
    elective_credits: float = 3.0                                          # size of one free-elective placeholder the planner adds (Duke: 1.0 unit)
    light_cap: float = 15.0                                                # most credits in a regular term for a "light" plan
    max_credit_choices: tuple[float, ...] = (12, 13, 14, 15, 16, 17)       # "most credits in any term" choices offered to students
    unit_label: str = "credits"                                            # what the school calls them ("units" at Duke)
    section_only_attributes: dict = field(default_factory=dict)             # {"ns:VALUE": "why"}: the tag is on the course but only special sections of it count, so holding the course proves nothing
    rule_fixes: dict = field(default_factory=dict)                          # {catalog year: {"pairs": ..., "amend": ...}}: corrections to machine-read rules (core/fixes.py)
    renamed_subjects: dict = field(default_factory=dict)                    # {"OLD": ("NEWA", "NEWB")}: program pages still say OLD, the course list no longer has it

    @classmethod
    def from_dict(cls, d: dict | None) -> "EngineConfig":
        """Build from a school's plain-data settings; unknown keys are ignored, missing keys keep defaults."""
        d = d or {}
        kw = {}
        if "grade_points" in d: kw["grade_points"] = {str(k): float(v) for k, v in d["grade_points"].items()}
        if "pass_only_grades" in d: kw["pass_only_grades"] = frozenset(d["pass_only_grades"])
        if d.get("honors_suffix"): kw["honors_suffix"] = str(d["honors_suffix"])
        if "term_credit_limits" in d: kw["term_credit_limits"] = (float(d["term_credit_limits"][0]), float(d["term_credit_limits"][1]))
        if "default_course_credits" in d: kw["default_course_credits"] = float(d["default_course_credits"])
        if d.get("terms"): kw["terms"] = tuple(TermSpec.from_dict(t) for t in d["terms"])
        if d.get("degree_credits") is not None: kw["degree_credits"] = float(d["degree_credits"])
        if d.get("elective_credits") is not None: kw["elective_credits"] = float(d["elective_credits"])
        if d.get("light_cap") is not None: kw["light_cap"] = float(d["light_cap"])
        if d.get("max_credit_choices"): kw["max_credit_choices"] = tuple(float(x) for x in d["max_credit_choices"])
        if d.get("unit_label"): kw["unit_label"] = str(d["unit_label"])
        if d.get("section_only_attributes"): kw["section_only_attributes"] = {str(k): str(v) for k, v in d["section_only_attributes"].items()}
        if d.get("rule_fixes"): kw["rule_fixes"] = dict(d["rule_fixes"])
        if d.get("renamed_subjects"): kw["renamed_subjects"] = {str(k): tuple(v) for k, v in d["renamed_subjects"].items()}
        return cls(**kw)

    def public(self) -> dict:
        """What the frontend may need to know about this school's calendar."""
        return {"terms": [t.to_dict() for t in self.terms], "degree_credits": self.degree_credits, "light_cap": self.light_cap,
                "max_credit_choices": list(self.max_credit_choices), "unit_label": self.unit_label, "default_course_credits": self.default_course_credits}

    def meets_min(self, grade: str | None, minimum: str | None) -> bool | None:
        """True/False if decidable, None if not (no grade yet, or a pass/fail grade against a letter minimum)."""
        if minimum is None:
            return True
        if grade is None:
            return None
        if grade in self.pass_only_grades:
            return None if minimum in self.grade_points else True
        if grade not in self.grade_points or minimum not in self.grade_points:
            return None
        return self.grade_points[grade] >= self.grade_points[minimum]
