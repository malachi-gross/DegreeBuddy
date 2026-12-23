"""UI blocks Buddy can put in the chat. The model never writes HTML: it calls a tool, the server validates the arguments against
the catalog and the plan, and streams one of these JSON blocks to the browser, which renders it with its own components."""
from __future__ import annotations
from typing import Literal
from pydantic import BaseModel, Field


class Issue(BaseModel):
    severity: Literal["error", "warning", "info"]
    message: str


class PlanChangeCard(BaseModel):
    type: Literal["plan_change"] = "plan_change"
    id: str
    title: str = Field(max_length=120)
    reason: str = Field(default="", max_length=600)
    ops: list[dict] = Field(max_length=80)          # enriched ops (see PlanContext.apply)
    terms: dict[str, str] = Field(default_factory=dict)       # ordinal -> label, for every term the ops mention
    progress: list[dict] = Field(default_factory=list)        # [{slug, name, before, after}] percent planned-or-done
    issues: list[Issue] = Field(default_factory=list)         # problems that remain after the change (warnings)
    resolved: int = 0                                          # plan problems this change fixes


class CourseItem(BaseModel):
    code: str
    title: str
    credits: float
    why: str = Field(default="", max_length=240)
    counts_for: list[str] = Field(default_factory=list)       # program names it counts toward
    term: int | None = None                                    # earliest term (from the suggested one) where prerequisites are met
    term_label: str = ""
    ready: bool | None = None                                  # prerequisites met in that term (None: could not be checked)
    needs: list[str] = Field(default_factory=list)            # what is missing when not ready
    in_plan: str | None = None                                 # term label if already planned


class CourseListCard(BaseModel):
    type: Literal["courses"] = "courses"
    title: str = Field(default="", max_length=120)
    term: int | None = None                                    # suggested term ordinal for the Add button
    term_label: str = ""
    items: list[CourseItem] = Field(max_length=12)


class ProgressItem(BaseModel):
    slug: str
    name: str
    percent: int | None                                        # None: the program's rules are too uncertain for a number
    status: str
    credits: dict                                              # {done, inprog, planned, missing, unknown}
    next: list[str] = Field(default_factory=list)


class ProgressCard(BaseModel):
    type: Literal["progress"] = "progress"
    items: list[ProgressItem]


class TermCourse(BaseModel):
    code: str
    title: str
    credits: float
    status: str


class TermCard(BaseModel):
    type: Literal["term"] = "term"
    term: int
    label: str
    credits: float
    cap: float | None = None
    courses: list[TermCourse]


class RepliesCard(BaseModel):
    type: Literal["replies"] = "replies"
    replies: list[str] = Field(max_length=4)


def dump(card: BaseModel) -> dict:
    return card.model_dump(mode="json")
