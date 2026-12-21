"""Duke adapter: Coursedog JSON -> canonical models. All data here is made up, in the shapes Duke's bulletin returns."""
from degreebuddy.schools import get_school
from degreebuddy.schools.duke import adapter as duke


def raw_course(**kw):
    d = {"subjectCode": "COMPSCI", "courseNumber": "201", "longName": "Data Structures and Algorithms", "name": "DATA STRUCTURES",
         "description": "Arrays, lists, trees.", "gradeMode": "Graded", "courseTypicallyOffered": "Fall and/or Spring",
         "credits": {"courseCount": 1, "numberOfCredits": 1, "repeatable": False, "creditHours": {"min": 1, "max": 1}},
         "attributes": ["USE - QS (QS - (QS) Quantitative Studies)", "CURR - CCI ((CCI) Cross Cultural Inquiry)", "SOMETHING ELSE"]}
    d.update(kw)
    return d


def test_registered_with_course_units():
    cfg = get_school("duke")
    assert cfg.engine["degree_credits"] == 34 and "duke.edu" in cfg.email_domains


def test_course_uses_units_and_curriculum_tags():
    c = duke.course_from_json(raw_course())
    assert c.code == "COMPSCI 201" and c.title == "Data Structures and Algorithms"
    assert (c.credits_min, c.credits_max) == (1.0, 1.0)
    assert c.attributes["duke.curriculum"] == ["QS", "CCI"] and c.attributes["duke.offered"] == ["Fall and/or Spring"]


def test_topics_course_ignores_the_odd_repeat_total():
    c = duke.course_from_json(raw_course(subjectCode="AAAS", courseNumber="190", credits={"numberOfCredits": 9, "repeatable": True, "creditHours": {"min": 1, "max": 1}}))
    assert (c.credits_min, c.credits_max) == (1.0, 1.0) and c.repeat_rules == "repeatable"


def test_half_and_variable_units():
    c = duke.course_from_json(raw_course(credits={"creditHours": {"min": 0.5, "max": 1}}))
    assert (c.credits_min, c.credits_max) == (0.5, 1.0)


def test_course_without_a_number_is_skipped():
    assert duke.course_from_json(raw_course(courseNumber="")) is None


PAGE = {"id": "x1", "name": "Made-Up Studies (BS) (U-MADE-BS)", "content":
        "<h1>Made-Up Studies (BS)</h1><p>Program Code: U-MADE-BS</p><h2>Academic Requirements</h2><p>At least 10 units.</p>"
        "<ul><li>Core (3 units)<ul><li>MADE 101</li><li>MADE 102</li></ul></li><li>Electives (7 units)</li></ul>"
        "<table><tr><td>MADE 301</td><td>1</td></tr></table>"}


def test_program_page_becomes_ordered_blocks():
    p = duke.program_from_page(PAGE, {"type": "Major"})
    assert p.slug == "u-made-bs" and p.name == "Made-Up Studies (BS)" and p.program_type == "major"
    kinds = [b["kind"] for b in p.blocks]
    assert kinds == ["heading", "text", "heading", "text", "text", "text"]
    assert p.blocks[4]["text"].splitlines() == ["- Core (3 units)", "  - MADE 101", "  - MADE 102", "- Electives (7 units)"]
    assert p.blocks[5]["text"] == "MADE 301 | 1"


def test_non_program_or_empty_pages_are_ignored():
    assert duke.program_from_page({"name": "C.6. Admissions", "content": "<p>x</p>"}, None) is None
    assert duke.program_from_page({"name": "Empty (BA) (U-EMPT-AB)", "content": ""}, None) is None


def test_trinity_curriculum_framework_counts_tags():
    c = duke.course_from_json(raw_course())
    pages = {"a": {"id": "a", "name": duke.GEN_ED_PAGE, "content": "<h2>Areas</h2><p>Complete the curriculum.</p>"}}
    fw = duke.framework_from_pages(pages, {c.code: c})
    assert fw[0].program_type == "gen_ed" and fw[0].blocks[-1] == {"kind": "attribute_tags", "attribute": "duke.curriculum", "counts": {"QS": 1, "CCI": 1}}


def test_prerequisite_sentence_comes_from_the_description():
    rt = duke.requisite_text
    assert rt("Study of lists. Prerequisite: Computer Science 101, 102, or 116. Instructor consent required. Not open to students with credit for X.") == \
        "Prerequisite: Computer Science 101, 102, or 116. Instructor consent required."
    assert rt("Prerequisites: MATH 21 and Physics 25 or consent of instructor. Seniors only. Offered fall.") == \
        "Prerequisites: MATH 21 and Physics 25 or consent of instructor. Seniors only."
    assert rt("Recommended prerequisite: Biology 201L.") == ""      # advice, not a rule
    assert rt("No prerequisite. Open to all.") == ""


def test_course_carries_its_prerequisite_text():
    c = duke.course_from_json(raw_course(description="Trees and graphs. Prerequisite: COMPSCI 201."))
    assert c.requisites_text == "Prerequisite: COMPSCI 201." and "Trees and graphs" in c.description
