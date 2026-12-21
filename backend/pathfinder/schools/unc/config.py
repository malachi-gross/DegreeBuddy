from pathfinder.schools.base import SchoolConfig
from pathfinder.schools.unc.adapter import UNCAdapter

UNC = SchoolConfig(
    slug="unc",
    name="UNC Chapel Hill",
    catalog_year="2026-27",
    sitemap_url="https://catalog.unc.edu/sitemap.xml",
    make_adapter=lambda sitemap: UNCAdapter(sitemap),
    attribute_namespaces={
        "unc.gen_ed": "IDEAs in Action general-education attribute codes (FC-*, FY-*, HI-*, RESEARCH, ...)",
        "unc.global_language": "Global Language proficiency marker",
    },
    evaluable_condition_kinds=("gpa", "residency"),
    theme={"accent": "#4B9CD3", "deep": "#13294B", "on_accent": "#13294B", "tint": "#E8F2FA", "short_name": "Carolina", "monogram": "C"},
    email_domains=("unc.edu",),
    engine={"honors_suffix": "H", "term_credit_limits": [12, 18], "degree_credits": 120,
            # UNC's summer has two sessions; modelled as one optional term for now
            "terms": [{"name": "fall", "offset": 0, "credit_min": 12, "credit_max": 18},
                      {"name": "spring", "offset": 1, "credit_min": 12, "credit_max": 18},
                      {"name": "summer", "offset": 1, "optional": True, "credit_min": 0, "credit_max": 9, "kind": "summer"}]},
)
