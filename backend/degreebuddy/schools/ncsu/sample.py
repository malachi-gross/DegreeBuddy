"""The landing page's sample plan: a full four-year Computer Science degree, built by hand from the published requirements.

SAMPLE_PLAN  terms of (code, short title, kind). kind: 0 major, 1 math/science, 2 general education, 3 elective. An empty code is a free elective.
SAMPLE_INFO  what the plan claims and what it takes for granted. `covers` gives each requirement its OWN courses (no course is used twice), because
             the audit engine can be generous about reuse; tests check it. `tools/landing_snapshot.py` checks the rest against the live catalog
             and writes frontend/lib/landing.json, which is what the site shows. Run it after any change here."""
SAMPLE_PLAN = (
    (("CH 101", "Molecular Science", 1), ("CH 102", "General Chemistry Lab", 1), ("MA 141", "Calculus I", 1), ("ENG 101", "Academic Writing", 2), ("E 102", "Engineering in the 21st Century", 0), ("E 115", "Computing Environments", 0)),
    (("CSC 116", "Intro to Computing - Java", 0), ("CSC 201", "Applied AI", 0), ("MA 241", "Calculus II", 1), ("PY 205", "Physics I", 1), ("E 101", "Intro to Engineering", 0)),
    (("CSC 216", "Software Development", 0), ("CSC 217", "Software Development Lab", 0), ("CSC 226", "Discrete Mathematics", 0), ("CSC 301", "Problem Solving with Applied AI", 0), ("MA 242", "Calculus III", 1), ("HESF 101", "Fitness and Wellness", 2)),
    (("CSC 230", "C and Software Tools", 0), ("CSC 316", "Data Structures", 0), ("MA 305", "Linear Algebra", 1), ("PY 208", "Physics II", 1), ("HI 254", "Modern U.S. History", 2)),
    (("CSC 246", "Operating Systems", 0), ("CSC 333", "Automata and Grammars", 0), ("CSC 342", "Web-based Computing", 0), ("ST 370", "Probability and Statistics", 1), ("ACC 210", "Financial Reporting", 3)),
    (("CSC 326", "Software Engineering", 0), ("CSC 379", "Ethics in Computing", 0), ("CSC 411", "Artificial Intelligence", 0), ("CSC 281", "Interactive Game Design", 0), ("ENG 331", "Communication for Engineering", 2), ("HESO 258", "Rock Climbing", 2)),
    (("CSC 417", "Programming Languages", 0), ("BUS 320", "Financial Management", 3), ("EC 201", "Microeconomics", 2), ("HI 233", "The World Since 1750", 2), ("PSY 200", "Intro to Psychology", 2)),
    (("CSC 492", "Senior Design Project", 0), ("CSC 405", "Computer Security", 0), ("PSY 340", "Human Factors Psychology", 3), ("ANT 261", "Technology in Society", 2), ("MUS 180", "Musical Experiences", 2)),
)

SAMPLE_INFO = {
    "program": "computer-science-bs", "program_name": "Computer Science, B.S.", "gen_ed": "general-education-program",
    "placed_out": (), "assumes": "Assumes placement into Calculus I and two years of high school language study.",
    "renamed": {"PY 205": "Physics for Engineers and Scientists I", "PY 208": "Physics for Engineers and Scientists II"},
    "season_ok": (),
    # required by name in the published program and its four-year plan, but missing from our course list: (full title, credits) from that plan
    "program_page_courses": {"CSC 201": ("Fundamentals of Applied AI", 3.0), "CSC 301": ("Problem Solving with Applied AI", 3.0),
                             "CSC 217": ("Software Development Fundamentals Lab", 1.0), "E 102": ("Engineering in the 21st Century", 2.0)},
    # the engine's rule asks for a course coded HES, a code NC State has replaced (HESF, HESO...); HESF 101 is the fitness course it means
    "engine_exceptions": ("GEP Health and Exercise Studies",),
    "backup": ("CSC 417", ("CSC 401", "CSC 422", "CSC 540")),
    "covers": {
        "Math": ("MA 141", "MA 241", "MA 242", "MA 305", "ST 370"),
        "Sciences": ("CH 101", "CH 102", "PY 205", "PY 208"),
        "Computer science core": ("CSC 116", "CSC 216", "CSC 217", "CSC 226", "CSC 230", "CSC 246", "CSC 316", "CSC 326", "CSC 333", "CSC 379", "CSC 492", "CSC 201", "CSC 301"),
        "CSC restricted electives (12 credits)": ("CSC 342", "CSC 411", "CSC 417", "CSC 405"),
        "Restricted electives, group A (6 credits)": ("ACC 210", "CSC 281"),
        "Restricted electives, group B (6 credits)": ("BUS 320", "PSY 340"),
        "College requirements": ("E 101", "E 102", "E 115", "EC 201"),
        "Writing and communication": ("ENG 101", "ENG 331"),
        "Humanities": ("HI 254", "HI 233"), "Social sciences": ("PSY 200",), "Interdisciplinary perspectives": ("ANT 261",),
        "Additional breadth": ("MUS 180",), "Health and exercise": ("HESF 101", "HESO 258"),
    },
}
