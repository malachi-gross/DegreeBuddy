"""School registry types. Everything a school contributes is declared here, in ONE place per school,
so shared code never branches on a school id."""
from __future__ import annotations
from dataclasses import asdict, dataclass, field
from typing import Callable
from degreebuddy.core.adapter import CourseSource, SchoolAdapter


@dataclass(frozen=True)
class Equivalent:
    """A published course equivalence (this school's course == another school's, or an exam score == a course).
    `certainty` is what we can honestly say: "published" (the school lists it), "likely" (matching title and content, not listed), "ask_advisor"."""
    external: str                 # what the student brings: "AP Calculus AB 4", "Wake Tech MAT 271", ...
    code: str                     # the course at this school it maps to
    certainty: str = "published"
    source_url: str = ""
    note: str = ""


@dataclass(frozen=True)
class SchoolConfig:
    slug: str
    name: str
    catalog_year: str
    sitemap_url: str
    make_adapter: Callable[[str], SchoolAdapter]        # takes the sitemap text
    attribute_namespaces: dict[str, str] = field(default_factory=dict)  # "unc.gen_ed": human description
    program_kinds: tuple[str, ...] = ("major", "minor", "certificate", "gen_ed", "other")
    evaluable_condition_kinds: tuple[str, ...] = ()      # condition kinds the audit engine may evaluate for this school
    filter_attributes: tuple[str, ...] = ()  # attribute keys offered as catalog filters
    graduate_from: int = 700                             # first course number that is graduate-only (UNC and Duke 700, NC State 600); lower numbers can still be open to advanced undergraduates
    attribute_labels: dict[str, str] = field(default_factory=dict)  # course attribute value -> plain-language name for catalog filters and chips
    theme: dict[str, str] = field(default_factory=dict)  # accent (school color), deep (dark companion), on_accent (text color on the accent), tint (pale wash), short_name (header lockup), monogram (one letter, fallback when there is no logo), logo (path under the frontend's /schools/), logo_kind ("mark" = bare symbol beside the name, "wordmark" = full lockup on a white plate that already carries the name);
                                                         # all optional, the UI falls back to a neutral theme
    email_domains: tuple[str, ...] = ()                  # sign-in is limited to these email domains (and their subdomains)
    engine: dict = field(default_factory=dict)           # audit-engine knobs as plain data: honors_suffix, term_credit_limits, grade_points, pass_only_grades
    crawl_interval_seconds: float = 1.2
    # --- the pack: everything the product needs to know about a school that is not catalog parsing ---
    portal: dict[str, str] = field(default_factory=dict)  # student-facing names: "portal" ("ConnectCarolina"), "cart" ("Shopping Cart"), "registration_url"
    registration: dict = field(default_factory=dict)     # registration windows, e.g. {"windows": [{"term": "fall-2027", "opens": "2027-04-04", "note": "by class year"}]}; dates are data, never hard-coded
    supports: dict[str, bool] = field(default_factory=dict)  # feature flags per school: "offering_history", "seat_readings", "audit_import", "linked_sections"; absent means False
    equivalents: tuple[Equivalent, ...] = ()             # published test-credit and transfer equivalents
    rule_fixes: dict = field(default_factory=dict)       # corrections to machine-read rules per catalog year (core/fixes.py); used from the code, not copied to the database
    section_only_attributes: dict[str, str] = field(default_factory=dict)  # {"ns:VALUE": "why"}: a tag only special sections of a course earn; also used from the code
    sharing_rules: dict = field(default_factory=dict)    # how double-counting works: {"default": "no_double_count", "notes": ...}; rule-level overrides live in the rules
    make_history_source: Callable[[], CourseSource] | None = None   # reads this school's schedule history (offerings/); None = no reader yet
    search_nicknames: dict[str, str] = field(default_factory=dict)  # catalog search names only this school needs, on top of api/course_search.NICKNAMES: {"calculus 3": "multivariable calculus"}. Keys are written as api/course_search.search_words leaves them: shared nicknames expanded ("calculus", not "calc"), numerals as digits, no "to" or "of"
    sample_plan: tuple = ()                              # the landing-page hero: terms of (code, title, kind) with kind 0 major, 1 math/science, 2 general education, 3 elective
    sample_info: dict = field(default_factory=dict)      # what that plan claims and assumes; read by tools/landing_snapshot.py only, so it is not copied to the database

    def snapshot(self) -> dict:
        """The plain-data copy stored in School.config (the one place that says which pack fields reach the database)."""
        return {"catalog_year": self.catalog_year, "attribute_namespaces": self.attribute_namespaces, "program_kinds": list(self.program_kinds),
                "evaluable_condition_kinds": list(self.evaluable_condition_kinds), "theme": self.theme, "attribute_labels": self.attribute_labels,
                "filter_attributes": list(self.filter_attributes), "graduate_from": self.graduate_from, "engine": self.engine, "email_domains": list(self.email_domains),
                "portal": self.portal, "registration": self.registration, "supports": self.supports,
                "equivalents": [asdict(e) for e in self.equivalents], "sharing_rules": self.sharing_rules, "search_nicknames": self.search_nicknames,
                "sample_plan": [[list(c) for c in term] for term in self.sample_plan]}
