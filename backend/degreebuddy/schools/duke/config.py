from degreebuddy.schools.base import SchoolConfig
from degreebuddy.schools.duke.sample import SAMPLE_INFO, SAMPLE_PLAN
from degreebuddy.schools.duke.adapter import DukeAdapter, CATALOG_YEAR

DUKE = SchoolConfig(
    slug="duke",
    name="Duke University",
    catalog_year=CATALOG_YEAR,
    sitemap_url="https://undergraduate.bulletins.duke.edu/",
    make_adapter=lambda sitemap: DukeAdapter(sitemap),
    attribute_namespaces={"duke.curriculum": "Duke curriculum tags (areas of knowledge, modes of inquiry, Trinity curriculum)",
                          "duke.offered": "Typical terms a course is offered"},
    program_kinds=("major", "minor", "certificate", "gen_ed", "other"),
    evaluable_condition_kinds=("gpa", "residency"),
    filter_attributes=("duke.curriculum",),
    attribute_labels={
        "ALP": "Arts, literature and performance", "CZ": "Civilizations", "NS": "Natural sciences", "QS": "Quantitative studies", "SS": "Social sciences",
        "CCI": "Cross-cultural inquiry", "EI": "Ethical inquiry", "FL": "Foreign language", "R": "Research", "STS": "Science, technology and society", "W": "Writing",
        "CE": "Creating and engaging with art", "HI": "Humanistic inquiry", "IJ": "Institutions, justice and power", "LG": "Language",
        "NW": "Investigating the natural world", "QC": "Quantitative and computational reasoning", "SB": "Social and behavioral analysis", "WR": "Writing (Trinity)",
    },
    # Duke blue; the Duke D (shapes taken from the Duke Blue Devils logo on Wikimedia Commons, devil head left out, white like the UNC mark; permission is the same open question as the other schools)
    theme={"accent": "#012169", "deep": "#001A57", "on_accent": "#FFFFFF", "tint": "#E8ECF5", "short_name": "Duke", "nickname": "Blue Devils", "monogram": "D", "logo": "/schools/duke.svg", "logo_kind": "mark"},
    email_domains=("duke.edu",),
    search_nicknames={"calculus 3": "multivariable calculus"},
    sample_plan=SAMPLE_PLAN,
    sample_info=SAMPLE_INFO,
    portal={"portal": "DukeHub"},      # registration dates are not filled in until confirmed with the registrar
    supports={},
    # Duke counts COURSE UNITS: a standard course is 1.0, a degree is 34 units, a full load is 4 to 5 courses
    engine={"term_credit_limits": [3, 5], "degree_credits": 34, "elective_credits": 1.0, "light_cap": 4.0, "default_course_credits": 1.0,
            "max_credit_choices": [3, 3.5, 4, 4.5], "unit_label": "units",
            "terms": [{"name": "fall", "offset": 0, "credit_min": 3, "credit_max": 5},
                      {"name": "spring", "offset": 1, "credit_min": 3, "credit_max": 5},
                      {"name": "summer", "offset": 1, "optional": True, "credit_min": 0, "credit_max": 2, "kind": "summer"}]},
)
