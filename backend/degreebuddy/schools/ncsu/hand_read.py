"""NC State pages whose requirements sit on a tab the first read did not know, read by hand on 24 December 2026.

Each function gets {heading: courses printed under it} (plan_grid.lists_on_page), so the long elective lists come from the page itself and only
the logic is written here. A person still has to approve them in the review dashboard."""
from __future__ import annotations
from degreebuddy.schools.ncsu.plan_grid import any_of_these, course, group, select

SUBJECT_LEVELS = [("BUS", 400, 499), ("EC", 300, 599), ("ECE", 300, 599), ("GN", 500, 599), ("ISE", 400, 599), ("MA", 500, 599), ("MAE", 300, 599),
                  ("MIE", 300, 499), ("MSE", 300, 599), ("NE", 300, 599), ("OR", 500, 599), ("PY", 400, 599), ("ST", 400, 599)]


def all_of(*items, grade: str | None = None) -> dict:
    """Items: a code, "A | B" (either), "A + B" (both), or a ready node. A code may carry its own grade: "MA 141 (C)"."""
    def one(text: str) -> dict:
        code, _, own = text.strip().rstrip(")").partition(" (")
        return course(code, own or grade)

    def item(x) -> dict:
        if isinstance(x, dict):
            return x
        return group("any_of", [group("all_of", [one(c) for c in side.split("+")]) for side in x.split("|")])
    return {"type": "all_of", "children": [item(x) for x in items]}


def section(name: str, root: dict, **more) -> dict:
    return {"name": name, "root": root, **more}


def approved(text: str) -> dict:
    return {"by_approval": True, "description": text}


def biochemistry(page):
    lab = any_of_these(page["Laboratory Analysis Elective"])
    advised = select([approved("Advised elective in mathematics, statistics or computer science, 200 level or above")], min_courses=1)
    science = select([approved("Advised elective in the sciences, mathematics or computer science, 200 level or above")], min_courses=1)
    life = select([{"codes": ["BIO 240", "BIO 245"], "by_approval": False}, approved("Upper-level life science course, 200 level or above")], min_credits=3, min_grade="C-")
    chem = "The matching courses for chemistry majors may be used instead (CH 103/104, 203/204, 225/226, 227/228)."
    pair = lambda a, b, c, d: {**group("any_of", [group("all_of", [course(x, "C-") for x in p]) for p in ((a, b), (c, d))]), "note": chem}
    return {"sections": [
        section("Orientation", all_of("BCH 103 | ALS 103 | ALS 303 | LSC 103", grade="C-")),
        section("English and Advanced Writing", all_of("ENG 101", "ENG 331 | ENG 333", grade="C-")),
        section("Mathematics", {"type": "any_of", "children": [all_of("MA 141", "MA 241", "MA 242", grade="C-"), all_of("MA 131", "MA 231", "ST 311", {**advised, "min_grade": "C-"}, grade="C-")]}),
        section("Physics", {"type": "any_of", "children": [all_of("PY 205 + PY 206", "PY 208 + PY 209", grade="C-"), all_of("PY 211", "PY 212", grade="C-")]}),
        section("Chemistry", all_of(pair("CH 101", "CH 102", "CH 103", "CH 104"), pair("CH 201", "CH 202", "CH 203", "CH 204"),
                                    pair("CH 221", "CH 222", "CH 225", "CH 226"), pair("CH 223", "CH 224", "CH 227", "CH 228"))),
        section("Physical Chemistry", {"type": "any_of", "children": [all_of("CH 331 | BCH 330", {**science, "min_grade": "C-"}, grade="C-"), all_of("CH 431", "CH 433", grade="C-")]}),
        section("Laboratory Analysis Elective", select(lab, min_credits=3, min_grade="C-", note="BCH 454 counts here only if it is not used as the Biochemistry Laboratory elective.")),
        section("Life Sciences", all_of("LSC 101", "BIO 181 (C-)", "BIO 183 (C-)", life, "BCH 451 (C-)", "BCH 453 (C-) | BCH 553 (C-)", "BCH 455 (C-) | BCH 555 (C-)", "MB 351 (C-)", "MB 352 (C-) | MB 354 (C-)", "GN 311 (C-)")),
        section("Biochemistry Laboratory Elective", all_of("BCH 452", "BCH 454 | ALS 499 | BCH 492 | BCH 493", grade="C-")),
        section("Cell Biology/Physiology", all_of("BIO 240 | BIO 245 | BIO 414 | PB 421", grade="C-")),
        section("Free Electives", select([{"any_course": True}], min_credits=8, note="12 hour S/U limit.")),
    ], "total_credits": {"min": 120, "max": 121}, "confidence": "medium", "ambiguities": [
        "PY 205 & 206 and PY 208 & 209 are printed with PY 211 and PY 212 as alternatives row by row; read as two sequences, because footnote 3 says PY 208 should follow PY 205.",
        "Free Electives are printed as 8 hours for the longer mathematics sequence."]}


def software_engineering(page):
    restricted = page["CSC Restricted Electives"]
    se_core, csc_se = any_of_these(page["CSC SE Core"]), any_of_these([*page["CSC SE Restricted Elective"], *page["CSC SE Core"]])
    business = {"ACC 210", "ACC 220", "ACC 280", "BUS 320", "BUS 340", "BUS 360", "BUS 370", "M 380", "MIE 201", "MIE 305", "MIE 310", "MIE 330"}
    se = [o for o in page["SE Restricted Electives"] if o[0] not in business]
    minor = {"kind": "other", "text": "Students must be enrolled in the Business Administration Minor for these courses to count"}
    levels = [{"subjects": [s], "level_min": a, "level_max": b} for s, a, b in SUBJECT_LEVELS]
    return {"sections": [
        section("Mathematics", all_of("MA 141 (C)", "MA 241 (C)", "MA 242", "MA 305", "ST 370")),
        section("Sciences", all_of("CH 101 (C)", "CH 102 (C)", "PY 205 (C)", "PY 208")),
        section("CSC Major", all_of("CSC 116 (C)", "CSC 216 (C)", "CSC 217 (C)", "CSC 226 (C)", "CSC 230", "CSC 246", "CSC 316", "CSC 326", "CSC 333", "CSC 379", "CSC 492")),
        section("Other Major", all_of("CSC 201 (C-)", "CSC 301", "ENG 331")),
        section("Other Restricted Elective, Group B", select([*any_of_these([*page["Other Restricted Elective - Group B"], *restricted]), *levels], [{"codes": ["ECE 309"]}], min_credits=3)),
        section("Concentration Courses", all_of("CSC 404 (C)", "CSC 408 (C)")),
        section("CSC SE Core", select(se_core, min_credits=3, min_grade="C")),
        section("CSC SE Restricted Electives", select(csc_se, min_credits=6, min_grade="C")),
        section("SE Restricted Electives", select([*any_of_these([*se, *page["CSC SE Restricted Elective"], *page["CSC SE Core"]]), {"codes": sorted(business), "when": minor}], min_credits=6)),
        section("College Requirements", all_of("E 101 (C)", "E 102 (C-)", "E 115 (C)", "EC 205 | EC 201 | ARE 201")),
        section("English Composition", all_of("ENG 101 (C)")),
    ], "total_credits": {"min": 121}, "confidence": "medium", "ambiguities": [
        "E 101 and ENG 101 carry a footnote 3 that the page does not print.",
        "The Group B list also names “CSC Restricted Elective Courses” (1-6 hours); the whole CSC list on the page is counted for it."]}


def digital_circuits(page):
    science = {"level_min": 400, "by_approval": True, "any_course": True, "description": "College of Science or College of Engineering courses, 400 level or higher, with permission of the advisor"}
    data = {"subjects": ["DSA"], "level_min": 200}
    return {"sections": [
        section("Mathematics", all_of("MA 141 (C)", "MA 241 (C)", "MA 242", "ST 371")),
        section("Science", all_of("CH 101 (C)", "CH 102 (C)", "PY 205 (C)", "PY 208")),
        section("Electrical Engineering Core", all_of("ECE 109 (C-)", "ECE 200 (C-)", "ECE 209 (C-)", "ECE 211 (C-)", "ECE 212 (C-)", "ECE 220 (C-)", "ECE 301", "ECE 302", "ECE 303",
                                                     "ECE 380 | ECE 381 | ECE 383", "ECE 484 | ECE 482", "ECE 485 | ECE 483")),
        section("Digital Circuits Concentration", all_of("ECE 310", "ECE 464 | ECE 564")),
        section("Digital Circuits Required Electives", select(any_of_these(page["Digital Circuits Required Electives"]), min_credits=6)),
        section("Open Electives", select([*any_of_these(page["Open Electives"]), data, science], min_credits=12, sub=[{"where": [data], "max_credits": 3}],
                                         note="Suggested: ECE 402, 403, 404, 422, 424, 426, 434, 545 and 546.")),
        section("Other Major", all_of("COM 110", "ENG 331")),
        section("College Requirements", all_of("E 101 (C-)", "E 102 (C-)", "E 115 (C-)", "EC 205 | EC 201 | ARE 201 | ARE 201A")),
        section("English Composition", all_of("ENG 101 (C-)")),
    ], "confidence": "medium", "constraints": [{"kind": "other", "text": "A minimum GPA of 3.5 is required to enroll in graduate-level courses."}],
        "ambiguities": ["ENG 101 is printed among the GEP rows; it is kept here because it needs a C- or higher."]}


def paleontology(page):
    a = [{"codes": ["BIO 230", "BIO 325", "MEA 202", "MEA 370", "MEA 450", "PB 445", "PB 545", "ANT 475"]}, approved("Paleontology research or teaching experience, approved by the Minor Coordinator")]
    b = [{"codes": ["BIO 330", "BIO 370", "BIO 440", "ZO 250", "ZO 317", "ZO 350", "ZO 402", "FW 444", "FW 544", "MEA 211", "HI 344", "HI 323", "HI 482", "ANT 421", "ANT 428", "ST 307", "ST 308", "ST 312"]}]
    return {"sections": [
        section("Required Courses", all_of("BIO 270", "BIO 323", "MEA 369", grade="C-")),
        section("Elective Courses", select([*a, *b], min_credits=9, min_grade="C-", sub=[{"where": a, "min_courses": 2}, {"where": b, "min_courses": 1}],
                                           note="List A: at least two. List B: one or more. Other courses can be approved by the Minor Coordinator.")),
    ], "total_credits": {"min": 18}, "confidence": "medium", "constraints": [
        {"kind": "other", "text": "2.0 GPA required in the minor for graduation."}, {"kind": "other", "text": "No course used in the minor can be taken for credit only (S/U)."},
        {"kind": "other", "text": "At least 9 credit hours of the minor must be completed at NC State."}]}


def professional_writing(page):
    tracks = ["General Writing Courses", "Scientific and Technical Writing Courses", "Journalism Courses", "Creative Writing Courses", "Data Science and AI Courses"]
    return {"sections": [
        section("Required Courses", all_of("ENG 214", "ENG 314", grade="C-")),
        section("Concentration Courses", {"type": "any_of", "children": [{**select(any_of_these(page[t]), min_credits=6, min_grade="C-"), "label": t} for t in tracks]}),
        section("Additional Elective", select(any_of_these([o for t in tracks for o in page[t]]), min_credits=3, min_grade="C-")),
    ], "total_credits": {"min": 15}, "confidence": "medium", "constraints": [
        {"kind": "other", "text": "Non-degree student status."}, {"kind": "other", "text": "An overall GPA of 2.0 or better for all courses used to satisfy the certificate requirements."}]}


def german(page):
    upper = [{"subjects": ["WLGE"], "level_min": 300, "level_max": 399, "credits_min": 3}]
    second = "WLGE 202 | WLGE 212"
    track = lambda name, root: section(name, root, alternative_of="Certificate track", track=name)
    return {"sections": [
        track("Track 1", all_of("WLGE 101", "WLGE 102", "WLGE 201", second, grade="C-")),
        track("Track 2", all_of("WLGE 102", "WLGE 201", second, select(upper, min_courses=1, min_grade="C-"), grade="C-")),
        track("Track 3", all_of("WLGE 201", second, select(upper, min_courses=1, min_grade="C-"), grade="C-")),
        track("Track 4", all_of(second, select(upper, min_courses=2, min_grade="C-"), grade="C-")),
    ], "total_credits": {"min": 12}, "confidence": "medium", "constraints": [
        {"kind": "other", "text": "At least six credit hours must be taken at NC State."}, {"kind": "other", "text": "An overall GPA of 2.0 or better for all courses used to satisfy the certificate requirements."}],
        "ambiguities": ["Students who place into WLGE 201 or 202 get credit for the course below it (tracks 3 and 4); that credit is not checked."]}


PAGES = {"biochemistry-bs": biochemistry, "computer-science-bs-software-engineering-concentration": software_engineering,
         "electrical-engineering-bs-digital-circuits-concentration": digital_circuits, "paleontology-minor": paleontology,
         "professional-writing-certificate": professional_writing, "german-certificate": german}

# For plan_grid.build: electives whose courses are not simply the list with the same name
LISTS = {"environmental-engineering-bs": {"Air Elective": ["Air Elective"], "ENE Senior Elective": ["ENE Senior Elective", "Air Elective"],
                                          "ENE Technical Breadth Elective": ["ENE Technical Breadth Elective", "ENE Senior Elective", "Air Elective", "CE Breadth Elective", "ENE Breadth Elective"]}}
ADVISED = {"biomedical-engineering-bs": ("STEM Elective",), "paper-science-engineering-bs-sustainable-packaging-production-concentration": ("SPP Elective",)}
