"""Corrections to UNC's machine-read rules (core/fixes.py explains the two kinds). `pairs.json` holds the courses that share a table cell on
the catalog's program pages; write it again from the stored pages with tools/find_pairs.py when a new catalog year is loaded."""
import json
from pathlib import Path

_FIRST_YEAR = ("College Thriving", "Data Literacy Lab", "First-Year Seminar or First-Year Launch", "English Composition and Rhetoric")

# catalog.unc.edu/undergraduate/ideas-in-action, 2026-27
_GEN_ED = [
    # "A single course may be used to fulfill only one Focus Capacity requirement (not including lab)."
    {"section": "Focus Capacities", "distinct_except": ["Empirical Investigation Lab"]},
    # "The same course may not be used to fulfill both the Research and Discovery requirement and the High-Impact Experience requirement."
    {"section": "Research and Discovery", "set": {"double_count": "forbidden"}},
    {"section": "High-Impact Experience or second Research and Discovery", "set": {"double_count": "forbidden"}},
    # "Students are required to complete the First-Year Foundation requirements within their first academic year on campus (two semesters), with the exception of Global Language."
    *({"section": "First-Year Foundations", "child": x, "set": {"within_terms": 2}} for x in _FIRST_YEAR),
    # FY-LAUNCH is not in it: that tag sits on ordinary courses (BIOL 101), and only their Launch sections are first-year courses
    {"limit": {"kind": "other", "scope": "overall", "text": "Students may take and receive credit for only one First-Year Seminar.",
               "limits": [{"where": [{"attributes": ["unc.gen_ed:FY-SEMINAR"]}], "max_courses": 1}]}},
]

RULE_FIXES = {"2026-27": {"pairs": json.loads((Path(__file__).parent / "pairs.json").read_text()), "amend": {"ideas-in-action": _GEN_ED}}}
