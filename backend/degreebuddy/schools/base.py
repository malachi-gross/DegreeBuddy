"""School registry types. Everything a school contributes is declared here, in ONE place per school,
so shared code never branches on a school id."""
from __future__ import annotations
from dataclasses import dataclass, field
from typing import Callable
from degreebuddy.core.adapter import SchoolAdapter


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
    attribute_labels: dict[str, str] = field(default_factory=dict)  # course attribute value -> plain-language name for catalog filters and chips
    theme: dict[str, str] = field(default_factory=dict)  # accent (school color), deep (dark companion), on_accent (text color on the accent), tint (pale wash), short_name (header lockup), monogram (one letter, fallback when there is no logo), logo (path under the frontend's /schools/), logo_kind ("mark" = bare symbol beside the name, "wordmark" = full lockup on a white plate that already carries the name);
                                                         # all optional, the UI falls back to a neutral theme
    email_domains: tuple[str, ...] = ()                  # sign-in is limited to these email domains (and their subdomains)
    engine: dict = field(default_factory=dict)           # audit-engine knobs as plain data: honors_suffix, term_credit_limits, grade_points, pass_only_grades
    crawl_interval_seconds: float = 1.2
