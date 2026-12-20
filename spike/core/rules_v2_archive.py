"""Shared rule language (v2, school-agnostic). One expression tree for BOTH
course requisites and program/degree requirements.

Design principles
-----------------
1. Closed vocabulary. Every node `type` and every enum is listed here. Anything a
   parser cannot express goes to a `condition` node or `unparsed`, never a new field.
2. Nothing school-specific in shared code. School concepts enter only as
   (a) namespaced attribute strings inside selectors, e.g. "unc.gen_ed:FC-PAST", and
   (b) the free `text` of conditions. A school's config tells the evaluator how to
   interpret the namespaces it owns; the engine just matches strings.
3. Total evaluation. Every node evaluates to {satisfied, partial, unsatisfied,
   unknown}. `condition` nodes are `unknown` unless the school config can evaluate
   their `kind`; `unknown` never silently becomes satisfied.
4. Counting is explicit: courses vs credits, minimums vs caps, and whether a
   course may count in more than one place (`double_count`).

Node types
----------
  all_of / any_of / n_of   boolean-style groups over child nodes
  course                    one specific course
  select                    "N courses / X credits from a pool" (pool = codes and/or filters)
  condition                 anything non-course: permission, standing, major, GPA, ...
"""
from __future__ import annotations
import re
from typing import Annotated, Literal, Union
from pydantic import BaseModel, Field, field_validator, model_validator

CODE_RE = re.compile(r"^[A-Z]{2,6} \d{2,4}[A-Z]{0,2}$")
Timing = Literal["before", "concurrent_ok", "concurrent_only"]  # prereq / pre-or-co / coreq
Confidence = Literal["high", "medium", "low"]


class _Base(BaseModel):
    model_config = {"extra": "forbid"}
    label: str | None = None   # human label shown in UI ("Gateway course")
    note: str | None = None    # catalog footnote / caveat text attached to this node, verbatim
    id: str | None = None      # stable id within a program, assigned by pipeline


class CourseNode(_Base):
    type: Literal["course"] = "course"
    code: str
    min_grade: str | None = None            # "C", "C-", "P" ...
    timing: Timing = "before"               # only meaningful in requisites

    @field_validator("code")
    @classmethod
    def _code(cls, v):
        if not CODE_RE.match(v):
            raise ValueError(f"bad course code {v!r}")
        return v


class Selector(BaseModel):
    """A pool of courses = (codes UNION filter matches) MINUS exclude_codes.

    Filters AND together; list values within one filter OR together.
    An all-empty selector means "any course" (only valid with level or credits limits).
    """
    model_config = {"extra": "forbid"}
    codes: list[str] = Field(default_factory=list)
    subjects: list[str] = Field(default_factory=list)     # ["COMP"] ; cross-listed courses match any of their subjects
    level_min: int | None = None                           # 400 == "400-level or above"
    level_max: int | None = None
    attributes: list[str] = Field(default_factory=list)   # namespaced: "unc.gen_ed:FC-PAST"
    exclude_codes: list[str] = Field(default_factory=list)
    description: str | None = None                         # catalog's wording for hard-to-filter pools

    @field_validator("codes", "exclude_codes")
    @classmethod
    def _codes(cls, v):
        for c in v:
            if not CODE_RE.match(c):
                raise ValueError(f"bad course code {c!r}")
        return v

    @field_validator("attributes")
    @classmethod
    def _attrs(cls, v):
        for a in v:
            if ":" not in a or "." not in a.split(":")[0]:
                raise ValueError(f"attribute must look like 'school.name:VALUE', got {a!r}")
        return v


class SelectNode(_Base):
    type: Literal["select"] = "select"
    pool: Selector
    min_courses: int | None = None
    min_credits: float | None = None
    max_courses: int | None = None         # cap ("no more than 2 courses may count")
    max_credits: float | None = None
    min_grade: str | None = None
    timing: Timing = "before"

    @model_validator(mode="after")
    def _need_amount(self):
        if self.min_courses is None and self.min_credits is None:
            raise ValueError("select needs min_courses or min_credits")
        return self


class ConditionNode(_Base):
    type: Literal["condition"] = "condition"
    kind: Literal["permission", "standing", "major", "program_admission", "test_score",
                  "gpa", "residency", "grade_policy", "experience", "other"]
    text: str                                # original wording, verbatim
    value: float | None = None               # e.g. GPA 2.0, residency credits 45, when numeric


class GroupNode(_Base):
    type: Literal["all_of", "any_of"]
    children: list["Node"] = Field(min_length=1)


class NOfNode(_Base):
    type: Literal["n_of"] = "n_of"
    n: int = Field(ge=1)
    children: list["Node"] = Field(min_length=1)

    @model_validator(mode="after")
    def _n_le_children(self):
        if self.n > len(self.children):
            raise ValueError("n_of: n exceeds number of children")
        return self


Node = Annotated[Union[GroupNode, NOfNode, CourseNode, SelectNode, ConditionNode], Field(discriminator="type")]
GroupNode.model_rebuild()
NOfNode.model_rebuild()


# ---------------------------------------------------------------- requisites
class Requisites(BaseModel):
    model_config = {"extra": "forbid"}
    root: Node | None = None                 # None = no requisites
    unparsed: str | None = None              # text we refused to structure
    confidence: Confidence = "high"
    ambiguities: list[str] = Field(default_factory=list)   # what a human should double-check


# ------------------------------------------------------- program requirements
class Constraint(BaseModel):
    """Program-wide rules that are not 'take these courses'."""
    model_config = {"extra": "forbid"}
    kind: Literal["min_gpa", "min_grade_in_scope", "min_total_credits", "residency_credits",
                  "residency_share", "overlap_limit", "max_credits_in_scope", "other"]
    scope: Literal["program", "program_core", "overall", "other"] = "program"
    value: float | None = None
    text: str                                # original wording


class Section(BaseModel):
    model_config = {"extra": "forbid"}
    name: str                                # "Gateway", "Core", "Electives", "Pathway: Theory" ...
    root: Node
    min_credits: float | None = None         # section total when stated
    optional: bool = False                   # e.g. elective pathways that are only suggestions
    double_count: Literal["allowed", "forbidden", "unspecified"] = "unspecified"


class ProgramRequirements(BaseModel):
    model_config = {"extra": "forbid"}
    sections: list[Section]
    total_credits: float | None = None       # program credit total when stated
    constraints: list[Constraint] = Field(default_factory=list)
    unparsed: str | None = None
    confidence: Confidence = "high"
    ambiguities: list[str] = Field(default_factory=list)


# ------------------------------------------------------------------- helpers
def walk(node: Node | None):
    if node is None:
        return
    yield node
    if isinstance(node, (GroupNode, NOfNode)):
        for c in node.children:
            yield from walk(c)


def course_codes(node: Node | None) -> set[str]:
    out: set[str] = set()
    for n in walk(node):
        if isinstance(n, CourseNode):
            out.add(n.code)
        elif isinstance(n, SelectNode):
            out.update(n.pool.codes)
    return out
