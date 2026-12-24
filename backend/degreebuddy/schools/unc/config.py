from degreebuddy.schools.base import SchoolConfig
from degreebuddy.schools.unc.rule_fixes import RULE_FIXES
from degreebuddy.schools.unc.history import UNCHistorySource
from degreebuddy.schools.unc.sample import SAMPLE_INFO, SAMPLE_PLAN
from degreebuddy.schools.unc.adapter import UNCAdapter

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
    filter_attributes=("unc.gen_ed",),
    attribute_labels={
        "FY-SEMINAR": "First-year seminar", "FY-LAUNCH": "First-year launch", "FC-AESTH": "Aesthetic and interpretive analysis", "FC-PAST": "Engagement with the human past",
        "FC-KNOWING": "Ways of knowing", "FC-POWER": "Power, difference and inequality", "FC-GLOBAL": "Global understanding", "FC-VALUES": "Ethical and civic values",
        "FC-CREATE": "Creative expression", "FC-QUANT": "Quantitative reasoning", "FC-NATSCI": "Natural science", "FC-LAB": "Science lab", "RESEARCH": "Research and discovery",
        "COMMBEYOND": "Communication beyond Carolina", "GLBL-LANG": "Global language", "HI-INTERN": "Internship (high-impact)", "HI-SERVICE": "Service learning (high-impact)",
        "HI-PERFORM": "Performance (high-impact)", "HI-LEARNTA": "Learning assistant (high-impact)", "HI-GENERAL": "High-impact experience", "HI-ABROAD": "Study abroad (high-impact)",
        "HI-COIL": "Global virtual exchange (high-impact)", "INTERDISCI": "Interdisciplinary", "LIFE-FIT": "Lifetime fitness", "FAD": "Foundations of American democracy",
    },
    theme={"accent": "#4B9CD3", "deep": "#13294B", "on_accent": "#FFFFFF", "tint": "#E8F2FA", "short_name": "UNC", "nickname": "Tar Heels", "monogram": "U", "logo": "/schools/unc.svg", "logo_kind": "mark"},
    email_domains=("unc.edu",),
    search_nicknames={"calculus 3": "calculus several variables", "intro psychology": "general psychology"},
    sample_plan=SAMPLE_PLAN,
    sample_info=SAMPLE_INFO,
    make_history_source=lambda: UNCHistorySource(),
    rule_fixes=RULE_FIXES,
    section_only_attributes={"unc.gen_ed:FY-LAUNCH": "only the sections offered as First-Year Launch count"},
    portal={"portal": "ConnectCarolina", "cart": "Shopping Cart"},      # registration dates are not filled in until confirmed with the registrar
    supports={"audit_import": True, "offering_history": True},
    engine={"honors_suffix": "H", "term_credit_limits": [12, 18], "degree_credits": 120,
            # UNC's summer has two sessions; modelled as one optional term for now
            "terms": [{"name": "fall", "offset": 0, "credit_min": 12, "credit_max": 18},
                      {"name": "spring", "offset": 1, "credit_min": 12, "credit_max": 18},
                      {"name": "summer", "offset": 1, "optional": True, "credit_min": 0, "credit_max": 9, "kind": "summer"}]},
)
