"""Canonical, school-agnostic data model.

Anything every university has lives in the typed fields. Anything only some
schools have (UNC's IDEAs-in-Action gen-ed, "Rules & Requirements", etc.)
goes in `attributes`, namespaced by school id, e.g. attributes["unc.gen_ed"].
The rules engine only reads typed fields + attribute *names* it is told about
by the school's config, so a new school never requires touching shared code.
"""
from __future__ import annotations
from pydantic import BaseModel, Field


class CourseRef(BaseModel):
    code: str                      # normalized "COMP 110"
    resolved: bool = True          # False if text mentioned a number we couldn't resolve


class Course(BaseModel):
    school_id: str
    catalog_year: str
    code: str                      # "COMP 110"
    subject: str                   # "COMP"
    number: str                    # "110", "101L"
    title: str
    credits_min: float
    credits_max: float
    description: str = ""
    requisites_text: str = ""      # raw text, as printed
    requisites_refs: list[CourseRef] = Field(default_factory=list)  # courses linked in that text
    grading: str | None = None
    repeat_rules: str | None = None
    same_as: list[str] = Field(default_factory=list)  # cross-listings
    formerly: list[str] = Field(default_factory=list)  # retired codes that still count as this course
    attributes: dict[str, list[str]] = Field(default_factory=dict)  # school-namespaced extras
    source_url: str = ""


class RequirementRow(BaseModel):
    """One row of a catalog requirement table, before any LLM interpretation."""
    kind: str                      # "header" | "course" | "or_course" | "comment"
    code: str | None = None
    codes: list[str] = Field(default_factory=list)  # code expanded across cross-listings
    title: str | None = None
    credits: str | None = None
    text: str | None = None
    footnotes: list[str] = Field(default_factory=list)


class ProgramRaw(BaseModel):
    school_id: str
    catalog_year: str
    slug: str
    name: str
    program_type: str | None = None   # school-specific vocab normalized later
    url: str
    rows: list[RequirementRow] = Field(default_factory=list)
    footnotes: list[str] = Field(default_factory=list)
    intro_text: str = ""
    blocks: list[dict] = Field(default_factory=list)  # ordered requirement-tab content, uninterpreted
    sample_plan: list[dict] = Field(default_factory=list)  # [{term, items:[...]}] when the catalog publishes one
    attributes: dict[str, list[str]] = Field(default_factory=dict)
