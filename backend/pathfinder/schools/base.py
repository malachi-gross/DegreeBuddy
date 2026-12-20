"""School registry types. Everything a school contributes is declared here, in ONE place per school,
so shared code never branches on a school id."""
from __future__ import annotations
from dataclasses import dataclass, field
from typing import Callable
from pathfinder.core.adapter import SchoolAdapter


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
    theme: dict[str, str] = field(default_factory=dict)  # accent color etc.
    email_domains: tuple[str, ...] = ()                  # sign-in is limited to these email domains (and their subdomains)
    engine: dict = field(default_factory=dict)           # audit-engine knobs as plain data: honors_suffix, term_credit_limits, grade_points, pass_only_grades
    crawl_interval_seconds: float = 1.2
