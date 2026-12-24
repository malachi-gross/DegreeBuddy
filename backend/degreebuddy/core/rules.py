"""Shared rule language v3 (school-agnostic). One expression tree for BOTH course
requisites and program/degree requirements.

Principles
----------
1. Closed vocabulary: every node type / enum is listed here. Anything a parser
   cannot express goes to a `condition`, an `advisory`, or `unparsed`. Never a new field.
2. Nothing school-specific in this file. School concepts enter only as namespaced
   attribute strings ("unc.gen_ed:FC-PAST", "unc.division:NATSCI") and free text.
   A school's config says how to evaluate the namespaces it owns; the engine only
   matches strings. Wildcard "unc.gen_ed:*" = has any value of that attribute.
3. Total evaluation: every node is satisfied / partial / unsatisfied / unknown.
   Unevaluable conditions and `when` predicates are `unknown`, never silently true.
4. Counting is explicit: courses vs credits, minimums vs caps, per-subset limits (`sub`),
   and whether a course may count in more than one place (`double_count`).
5. Advice is not a requirement: "recommended", "helpful", "strongly encouraged" go to
   `advisories`, never into the tree.

v3.1 additions (second round, hardest 4 documents): tracks spanning several sections, `track`,
section-level `when`/`exempt_if`, `exclusive` ("additional" = not counted elsewhere), union `where` and
exclusions in SubLimit, course-number `suffixes` (lab "L"), `overflow_from` pools, `by_approval`,
program-wide `limits`, section-referencing constraints, legacy `formerly` codes, graduation-term applicability.
Conventions: level bounds are inclusive ("above 520" -> level_min 521); conditional amounts are modelled as
alternative nodes with different `when`; "N or reduced N for some majors" likewise.

v3 additions (from the UNC spike, 11 documents): union pools with exclusions, `sub` limits inside
a pool, course bundles (lecture+lab), alternative sections (tracks), `when` applicability
(program / degree / cohort), credit ranges, mutual exclusion, ordering, substitution,
credit-source limits, advisories, more condition kinds.
"""
from __future__ import annotations
import re
from typing import Annotated, Literal, Union
from pydantic import BaseModel, Field, field_validator, model_validator

CODE_RE = re.compile(r"^[A-Z&]{1,10} \d{2,4}[A-Z]{0,3}$")
ATTR_RE = re.compile(r"^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*:(\*|[A-Za-z0-9_\-./ ]+)$")
Timing = Literal["before", "concurrent_ok", "concurrent_only"]
Confidence = Literal["high", "medium", "low"]


def _check_codes(v):
    for c in v:
        if not CODE_RE.match(c):
            raise ValueError(f"bad course code {c!r}")
    return v


class Strict(BaseModel):
    model_config = {"extra": "forbid"}


# ------------------------------------------------------------- applicability
class Applicability(Strict):
    """When a rule applies at all. Unevaluable => the rule's result is `unknown`."""
    kind: Literal["program", "degree_type", "cohort", "graduation_term", "course_taken", "other"]
    values: list[str] = Field(default_factory=list)   # program ids / "B.A." / entry-term range / codes
    text: str                                         # original wording ("students starting fall 2025 or after")


class Advisory(Strict):
    text: str
    codes: list[str] = Field(default_factory=list)

    _c = field_validator("codes")(lambda cls, v: _check_codes(v))


class CreditRange(Strict):
    min: float
    max: float | None = None   # None = same as min

    @model_validator(mode="after")
    def _ok(self):
        if self.max is not None and self.max < self.min:
            raise ValueError("credit range max < min")
        return self


# --------------------------------------------------------------------- pools
class Filter(Strict):
    """One term of a pool. Fields AND together; list values inside one field OR together."""
    codes: list[str] = Field(default_factory=list)
    subjects: list[str] = Field(default_factory=list)       # cross-listed courses match any of their subjects
    level_min: int | None = None                             # 400 == "400-level and above"
    level_max: int | None = None
    attributes: list[str] = Field(default_factory=list)     # "school.name:VALUE" or "school.name:*"
    credits_min: float | None = None                         # per-course minimum ("three or more credit hours each")
    credits_max: float | None = None
    bundles: list[list[str]] = Field(default_factory=list)  # courses taken together count as ONE pick (lecture + lab)
    suffixes: list[str] = Field(default_factory=list)       # course-number letter suffix, e.g. ["L"] = lab designation
    overflow_from: list[str] = Field(default_factory=list)  # section names whose surplus courses may fill this pool
    by_approval: bool = False                                # "or other courses by approval" (membership needs sign-off)
    when: Applicability | None = None                        # this term only applies to some students (cohort, program)
    any_course: bool = False                                 # explicit "any course" (use with exclusions/sub limits)
    description: str | None = None                           # catalog wording for pools we cannot fully filter

    _c = field_validator("codes")(lambda cls, v: _check_codes(v))

    @field_validator("bundles")
    @classmethod
    def _b(cls, v):
        for b in v:
            if len(b) < 2:
                raise ValueError("a bundle needs 2+ courses")
            _check_codes(b)
        return v

    @field_validator("attributes")
    @classmethod
    def _a(cls, v):
        for a in v:
            if not ATTR_RE.match(a):
                raise ValueError(f"attribute must look like 'school.name:VALUE', got {a!r}")
        return v

    @model_validator(mode="after")
    def _nonempty(self):
        if not (self.codes or self.subjects or self.level_min is not None or self.level_max is not None or self.attributes
                or self.credits_min is not None or self.credits_max is not None or self.bundles or self.any_course or self.suffixes or self.overflow_from
                or self.description):
            raise ValueError("empty filter: set something, or any_course=True")
        return self


class Selector(Strict):
    """pool = UNION(include filters) MINUS UNION(exclude filters)."""
    include: list[Filter] = Field(min_length=1)
    exclude: list[Filter] = Field(default_factory=list)


class SubLimit(Strict):
    """A count/credit rule on the subset of selected courses matching `where`.
    e.g. 'at least two must be 400+', 'no more than 6 credits at the 300 level'."""
    where: list[Filter] = Field(min_length=1)   # UNION of filters (a single Filter is accepted and wrapped)
    exclude: list[Filter] = Field(default_factory=list)
    min_courses: int | None = None
    min_credits: float | None = None
    max_courses: int | None = None
    max_credits: float | None = None

    @field_validator("where", mode="before")
    @classmethod
    def _wrap(cls, v):
        return [v] if isinstance(v, (dict, Filter)) else v

    @model_validator(mode="after")
    def _any(self):
        if all(x is None for x in (self.min_courses, self.min_credits, self.max_courses, self.max_credits)):
            raise ValueError("SubLimit needs a min or max")
        return self


# --------------------------------------------------------------------- nodes
class _Base(Strict):
    label: str | None = None
    note: str | None = None            # catalog footnote / caveat text, verbatim
    id: str | None = None
    when: Applicability | None = None  # rule only applies if this holds
    exempt_if: Applicability | None = None  # students matching this are exempt (athletes, ROTC...)
    exclusive: bool = False            # "additional": courses used here may not also count elsewhere in the program
    within_terms: int | None = Field(default=None, ge=1)  # "in the first academic year": to be taken in the student's first N regular terms


class CourseNode(_Base):
    type: Literal["course"] = "course"
    code: str
    aliases: list[str] = Field(default_factory=list)   # cross-listed codes of the SAME course
    formerly: list[str] = Field(default_factory=list)  # retired codes that still count as this course ("previously MATH 547")
    min_grade: str | None = None
    timing: Timing = "before"

    _c = field_validator("code")(lambda cls, v: _check_codes([v])[0])
    _a = field_validator("aliases", "formerly")(lambda cls, v: _check_codes(v))


class SelectNode(_Base):
    type: Literal["select"] = "select"
    pool: Selector
    min_courses: int | None = None
    min_credits: float | None = None
    max_courses: int | None = None
    max_credits: float | None = None
    sub: list[SubLimit] = Field(default_factory=list)
    min_grade: str | None = None
    timing: Timing = "before"

    @model_validator(mode="after")
    def _need_amount(self):
        if self.min_courses is None and self.min_credits is None:
            raise ValueError("select needs min_courses or min_credits")
        return self


class ConditionNode(_Base):
    type: Literal["condition"] = "condition"
    kind: Literal["permission", "approval", "standing", "major", "program_admission", "test_score", "gpa",
                  "residency", "proficiency", "activity", "grade_policy", "experience", "other"]
    text: str
    value: float | None = None


class GroupNode(_Base):
    type: Literal["all_of", "any_of"]
    children: list["Node"] = Field(min_length=1)
    distinct: bool = False             # all_of: a course may answer only ONE of the children ("one course per category")


class NOfNode(_Base):
    type: Literal["n_of"] = "n_of"
    n: int = Field(ge=1)
    children: list["Node"] = Field(min_length=1)

    @model_validator(mode="after")
    def _n(self):
        if self.n > len(self.children):
            raise ValueError("n_of: n exceeds number of children")
        return self


Node = Annotated[Union[GroupNode, NOfNode, CourseNode, SelectNode, ConditionNode], Field(discriminator="type")]
GroupNode.model_rebuild()
NOfNode.model_rebuild()


# ---------------------------------------------------------------- requisites
class Requisites(Strict):
    root: Node | None = None
    unparsed: str | None = None
    confidence: Confidence = "high"
    advisories: list[Advisory] = Field(default_factory=list)
    ambiguities: list[str] = Field(default_factory=list)


# ------------------------------------------------------- program requirements
class Constraint(Strict):
    kind: Literal["min_gpa", "min_grade_in_scope", "min_total_credits", "residency_credits", "residency_share",
                  "overlap_limit", "max_credits_in_scope", "mutually_exclusive", "course_order",
                  "credit_source", "substitution", "max_sections", "no_double_count", "program_sub_limit",
                  "time_window", "grade_policy", "enrollment", "other"]
    scope: Literal["program", "program_core", "section", "overall", "other"] = "program"
    value: float | None = None
    codes: list[str] = Field(default_factory=list)    # mutually_exclusive: the set; course_order: [first, then...]; substitution: [replaced, replacement...]
    sections: list[str] = Field(default_factory=list)  # section names: no_double_count (a course counts in only one), max_sections (pick at most `value`), credit_source scope
    limits: list["SubLimit"] = Field(default_factory=list)  # program_sub_limit: counts across ALL sections ("at least two major courses above 400")
    sources: list[str] = Field(default_factory=list)  # credit_source: e.g. ["transfer","by_exam"] allowed/forbidden per text
    when: Applicability | None = None
    text: str

    _c = field_validator("codes")(lambda cls, v: _check_codes(v))


class Section(Strict):
    name: str
    root: Node
    credits: CreditRange | None = None       # stated section total (ranges allowed)
    optional: bool = False                   # suggested groupings that are not required
    alternative_of: str | None = None        # sections sharing this id belong to one either/or choice
    track: str | None = None                 # which choice this section belongs to (default: its own name); several sections may share a track
    when: Applicability | None = None
    exempt_if: Applicability | None = None
    double_count: Literal["allowed", "forbidden", "unspecified"] = "unspecified"
    advisories: list[Advisory] = Field(default_factory=list)


class ProgramRequirements(Strict):
    sections: list[Section]
    total_credits: CreditRange | None = None
    constraints: list[Constraint] = Field(default_factory=list)
    advisories: list[Advisory] = Field(default_factory=list)
    unparsed: str | None = None
    confidence: Confidence = "high"
    ambiguities: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _tracks(self):
        groups: dict[str, set[str]] = {}
        for sec in self.sections:
            if sec.alternative_of:
                groups.setdefault(sec.alternative_of, set()).add(sec.track or sec.name)
        for g, tracks in groups.items():
            if len(tracks) < 2:
                raise ValueError(f"alternative_of {g!r} needs at least 2 distinct tracks")
        return self


# ------------------------------------------------------------------- helpers
def walk(node):
    if node is None:
        return
    yield node
    if isinstance(node, (GroupNode, NOfNode)):
        for c in node.children:
            yield from walk(c)


def course_codes(node) -> set[str]:
    out: set[str] = set()
    for n in walk(node):
        if isinstance(n, CourseNode):
            out.add(n.code); out.update(n.aliases); out.update(n.formerly)
        elif isinstance(n, SelectNode):
            for f in n.pool.include + n.pool.exclude:
                out.update(f.codes)
                for b in f.bundles: out.update(b)
    return out


Constraint.model_rebuild()
