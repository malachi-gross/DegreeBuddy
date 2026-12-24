from degreebuddy.schools.base import SchoolConfig
from degreebuddy.schools.ncsu.history import NCSUHistorySource
from degreebuddy.schools.ncsu.sample import SAMPLE_INFO, SAMPLE_PLAN
from degreebuddy.schools.ncsu.adapter import NCSUAdapter
from degreebuddy.schools.ncsu.rule_fixes import RULE_FIXES

NCSU = SchoolConfig(
    slug="ncsu",
    name="NC State University",
    catalog_year="2026-27",
    sitemap_url="https://catalog.ncsu.edu/sitemap.xml",
    make_adapter=lambda sitemap: NCSUAdapter(sitemap),
    attribute_namespaces={"ncsu.gep": "General Education Program (GEP) category tags", "ncsu.offered": "Typical terms a course is offered"},
    program_kinds=("major", "minor", "certificate", "concentration", "gen_ed", "other"),
    rule_fixes=RULE_FIXES,
    evaluable_condition_kinds=("gpa", "residency"),
    filter_attributes=("ncsu.gep",),
    graduate_from=600,                       # 500-level courses are open to advanced undergraduates; 600 and up are graduate-only
    theme={"accent": "#CC0000", "deep": "#1B1B1B", "on_accent": "#FFFFFF", "tint": "#F7E9E9", "short_name": "NC State", "nickname": "Wolfpack", "monogram": "N", "logo": "/schools/ncsu.svg", "logo_kind": "mark"},
    email_domains=("ncsu.edu",),
    sample_plan=SAMPLE_PLAN,
    sample_info=SAMPLE_INFO,
    make_history_source=lambda: NCSUHistorySource(),
    portal={"portal": "MyPack Portal"},      # registration dates are not filled in until confirmed with the registrar
    supports={"offering_history": True},
    engine={"term_credit_limits": [12, 18], "degree_credits": 120,
            # The GEP health page asks for a credit of "HES 100-level (Fitness and Wellness)"; the catalog now splits HES into these (only HESF has 100-level courses)
            "renamed_subjects": {"HES": ["HESF", "HESA", "HESO", "HESR", "HESS", "HEST"]},
            "terms": [{"name": "fall", "offset": 0, "credit_min": 12, "credit_max": 18},
                      {"name": "spring", "offset": 1, "credit_min": 12, "credit_max": 18},
                      {"name": "summer", "offset": 1, "optional": True, "credit_min": 0, "credit_max": 9, "kind": "summer"}]},
)
