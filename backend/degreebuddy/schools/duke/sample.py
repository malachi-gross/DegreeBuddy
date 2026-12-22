"""The landing page's sample plan: a full four-year Computer Science degree, built by hand from the published requirements.

SAMPLE_PLAN  terms of (code, short title, kind). kind: 0 major, 1 math/science, 2 general education, 3 elective. An empty code is a free elective.
SAMPLE_INFO  what the plan claims and what it takes for granted. `covers` gives each requirement its OWN courses (no course is used twice), because
             the audit engine can be generous about reuse; tests check it. `tools/landing_snapshot.py` checks the rest against the live catalog
             and writes frontend/lib/landing.json, which is what the site shows. Run it after any change here."""
SAMPLE_PLAN = (
    (("COMPSCI 101L", "Intro to Computer Science", 0), ("MATH 111L", "Calculus I", 1), ("WRITING 120", "Academic Writing", 2), ("ECON 101", "Economic Principles", 2)),
    (("COMPSCI 201", "Data Structures", 0), ("MATH 112L", "Calculus II", 1), ("SPANISH 203", "Intermediate Spanish 1", 2), ("ENGLISH 101", "The Art of Reading", 2)),
    (("COMPSCI 210D", "Computer Systems", 0), ("COMPSCI 230", "Discrete Math", 0), ("MATH 212", "Multivariable Calculus", 1), ("SPANISH 204", "Intermediate Spanish 2", 2)),
    (("COMPSCI 330", "Analysis of Algorithms", 0), ("MATH 221", "Linear Algebra", 1), ("PHYSICS 151L", "Mechanics", 1), ("PHIL 101", "Intro to Philosophy", 2)),
    (("COMPSCI 310", "Operating Systems", 0), ("MATH 230", "Probability", 1), ("CULANTH 101", "Cultural Anthropology", 2), ("SPANISH 301", "Advanced Spanish Writing", 2), ("", "Free elective", 3)),
    (("COMPSCI 351", "Computer Security", 0), ("COMPSCI 216", "Everything Data", 0), ("ETHICS 101", "Living an Ethical Life", 2), ("EVANTH 101", "Evolutionary Anthropology", 1)),
    (("COMPSCI 371", "Machine Learning", 0), ("COMPSCI 316", "Database Systems", 0), ("THEATRST 145S", "Acting", 2), ("", "Free elective", 3)),
    (("COMPSCI 408", "Delivering Software", 3), ("COMPSCI 342", "Information and the Internet", 0), ("POLSCI 116", "American Politics", 2), ("", "Free elective", 3), ("", "Free elective", 3)),
)

SAMPLE_INFO = {
    "program": "u-cps-bs", "program_name": "Computer Science, B.S.", "gen_ed": None,      # no machine-readable gen-ed rules for Duke yet, so the page claims only the major
    "placed_out": (), "assumes": "Assumes placement into Calculus I and Intermediate Spanish.",
    "renamed": {}, "season_ok": (),
    "backup": ("MATH 230", ("MATH 231", "STA 240L", "MATH 340")),
    "covers": {
        "Intro course": ("COMPSCI 101L",), "Calculus": ("MATH 111L", "MATH 112L"), "Probability": ("MATH 230",),
        "Required computer science": ("COMPSCI 201", "COMPSCI 230", "COMPSCI 210D", "COMPSCI 330"),
        "Multivariable calculus and linear algebra": ("MATH 212", "MATH 221"),
        "Systems": ("COMPSCI 310",), "Artificial intelligence": ("COMPSCI 371",),
        "Electives": ("COMPSCI 351", "COMPSCI 216", "COMPSCI 316", "COMPSCI 342"),
    },
}
