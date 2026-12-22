"""The landing page's sample plan: a full four-year Computer Science degree, built by hand from the published requirements.

SAMPLE_PLAN  terms of (code, short title, kind). kind: 0 major, 1 math/science, 2 general education, 3 elective. An empty code is a free elective.
SAMPLE_INFO  what the plan claims and what it takes for granted. `covers` gives each requirement its OWN courses (no course is used twice), because
             the audit engine can be generous about reuse; tests check it. `tools/landing_snapshot.py` checks the rest against the live catalog
             and writes frontend/lib/landing.json, which is what the site shows. Run it after any change here."""
SAMPLE_PLAN = (
    (("COMP 110", "Intro to Programming", 0), ("MATH 231", "Calculus I", 1), ("ENGL 105", "English Composition", 2), ("ENGL 57", "Science Fictions", 2), ("IDST 101", "College Thriving", 2)),
    (("COMP 210", "Data Structures", 0), ("COMP 283", "Discrete Structures", 0), ("MATH 232", "Calculus II", 1), ("SPAN 203", "Intermediate Spanish I", 2), ("IDST 111L", "Data Literacy Lab", 2), ("LFIT 113", "Weight Training", 2)),
    (("COMP 211", "Systems Fundamentals", 0), ("COMP 301", "Foundations of Programming", 0), ("MATH 233", "Calculus III", 1), ("PHYS 118", "Mechanics", 1)),
    (("COMP 311", "Computer Organization", 0), ("MATH 347", "Linear Algebra", 1), ("PHYS 119", "Electromagnetism", 1), ("POLI 100", "American Democracy", 2), ("SPAN 204", "Intermediate Spanish II", 2)),
    (("COMP 455", "Models of Languages", 0), ("COMP 426", "Modern Web Programming", 0), ("STOR 435", "Intro to Probability", 1), ("COMP 227", "Effective Peer Teaching", 2), ("HIST 128", "American History since 1865", 2)),
    (("COMP 550", "Algorithms and Analysis", 0), ("COMP 421", "Files and Databases", 0), ("MUSC 121", "Tonal Music I", 2), ("GEOG 210I", "Global Issues", 2), ("", "Free elective", 3)),
    (("COMP 431", "Internet Services", 0), ("COMP 433", "Mobile Computing", 0), ("COMP 495", "Mentored Research", 2), ("COMM 113", "Public Speaking", 2), ("GEOG 121", "Geographies of Globalization", 2)),
    (("COMP 523", "Software Engineering Lab", 0), ("INLS 201", "Information Science", 2), ("SOCI 101", "Intro to Sociology", 2), ("PHIL 160", "Virtue, Value, Happiness", 2), ("", "Free elective", 3)),
)

SAMPLE_INFO = {
    "program": "computer-science-major-bs", "program_name": "Computer Science, B.S.", "gen_ed": "ideas-in-action",
    "placed_out": ("MATH 110", "MATH 130", "SPAN 102"),
    "assumes": "Assumes placement into Calculus I and Intermediate Spanish.",
    "renamed": {"MATH 231": "Calculus of Functions of One Variable I", "MATH 232": "Calculus of Functions of One Variable II", "MATH 233": "Calculus of Functions of Several Variables"},
    # a required course too new to have five years of history: nothing else can take its place
    "season_ok": ("IDST 111L",),
    "backup": ("HIST 128", ("HIST 127", "HIST 140", "CLAS 122")),      # (course that filled up, what the swap engine offers instead)
    "covers": {
        "Gateway": ("COMP 110",),
        "Core": ("COMP 210", "COMP 211", "COMP 301", "COMP 311", "COMP 283", "COMP 455", "COMP 550"),
        "Five COMP courses numbered 420 or higher": ("COMP 421", "COMP 426", "COMP 431", "COMP 433", "COMP 523"),
        "Math and statistics": ("MATH 231", "MATH 232", "MATH 233", "MATH 347", "STOR 435"),
        "Two science courses": ("PHYS 118", "PHYS 119"),
        "First-year foundations": ("ENGL 105", "ENGL 57", "IDST 101", "IDST 111L", "SPAN 203"),
        "Aesthetic analysis": ("MUSC 121",), "Creative expression": ("SPAN 204",), "Human past": ("HIST 128",), "Ethical and civic values": ("PHIL 160",),
        "Global understanding": ("GEOG 121",), "Power and society": ("SOCI 101",), "Ways of knowing": ("INLS 201",),
        "Research and discovery": ("COMP 495",), "High-impact experience": ("COMP 227",), "Communication beyond Carolina": ("COMM 113",),
        "Interdisciplinary": ("GEOG 210I",), "Foundations of American democracy": ("POLI 100",), "Lifetime fitness": ("LFIT 113",),
    },
}
