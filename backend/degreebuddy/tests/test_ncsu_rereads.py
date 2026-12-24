"""NC State pages that print required courses as a semester grid, or on a tab with another name: reading them, and using the result."""
import json
from degreebuddy.core.fixes import apply_fixes
from degreebuddy.core.rules import ProgramRequirements
from degreebuddy.ingest.hashing import stable_hash
from degreebuddy.platforms.courseleaf import parse_requirement_blocks
from degreebuddy.schools import get_school
from degreebuddy.schools.ncsu.plan_grid import build, words


def row(cell, hours="", mark="", indent=False):
    cell = f'<div class="blockindent">{cell}</div>' if indent else cell
    return f'<tr class="even"><td class="codecol">{cell}{f"<sup>{mark}</sup>" if mark else ""}</td><td class="titlecol">T</td><td class="hourscol">{hours}</td></tr>'


def a(code):
    return f'<a class="bubblelink code" title="{code}">{code}</a>'


GRID = f"""<div id="planrequirementstextcontainer"><h2>Plan Requirements</h2><table class="sc_plangrid">
<tr class="plangridyear"><th colspan="3">First Year</th></tr><tr class="plangridterm"><th>Fall Semester</th></tr>
{row(a("CH 101"), 3, "1")}{row(a("CH 201") + " &amp; " + a("CH 202"), 4)}{row("CE 215 or " + a("MAE 208"), 3, "2", True)}
{row("Select one of the following:", 3)}{row(a("EC 201"), indent=True)}{row(a("EC 205"), indent=True)}{row("Tech Elective", 3)}
<tr class="plangridsum"><td></td><td>Hours</td><td class="hourscol">16</td></tr>
<tr class="plangridyear"><th colspan="3">Second Year</th></tr>
{row(a("ISE 408") + " or " + a("ISE 441") + " or " + a("ISE 453"), 3)}{row(a("ISE 441") + " or " + a("ISE 408") + " or " + a("ISE 453"), 3)}
{row("Tech Elective", 3)}{row("Mystery Elective", 3)}{row("GEP Requirement", 3)}
<tr class="plangridtotal"><td></td><td>Total Hours</td><td class="hourscol">30</td></tr></table>
<dl class="sc_footnotes"><dt>1</dt><dd>A grade of C or higher is required.</dd><dt>2</dt><dd>A grade of C- or higher is required.</dd></dl>
<h3>Technical Electives</h3><table class="sc_courselist"><tbody>{row(a("CE 476/576"), 3)}{row(a("PY 205") + " &amp; " + a("PY 206"), 4)}</tbody></table>
<dl class="sc_footnotes"><dt>1</dt><dd>Another table's note.</dd></dl></div>"""
STORED = {"sections": [{"name": "Unrelated", "root": {"type": "course", "code": "ZZ 100"}}]}


def built():
    return build(parse_requirement_blocks(GRID, "#planrequirementstextcontainer", grids=True), STORED)


def test_grids_are_read_only_when_asked_for():
    assert not any(b["kind"] == "plan" for b in parse_requirement_blocks(GRID, "#planrequirementstextcontainer"))


def test_required_courses_choices_and_grades():
    out = built()
    ProgramRequirements.model_validate(out)
    first, second = (s["root"]["children"] for s in out["sections"][:2])
    assert first[0] == {"type": "course", "code": "CH 101", "min_grade": "C"}
    assert first[1] == {"type": "all_of", "children": [{"type": "course", "code": "CH 201"}, {"type": "course", "code": "CH 202"}]}
    assert [(c["code"], c["min_grade"]) for c in first[2]["children"]] == [("CE 215", "C-"), ("MAE 208", "C-")]     # CE 215 is printed without a link
    assert [c["code"] for c in first[3]["children"]] == ["EC 201", "EC 205"]
    assert second == [{"type": "select", "pool": {"include": [{"codes": ["ISE 408", "ISE 441", "ISE 453"]}]}, "min_courses": 2}]      # the same choice printed twice is two picks


def test_electives_take_their_amount_from_the_grid_and_their_courses_from_the_list():
    out = {s["name"]: s["root"] for s in built()["sections"]}
    assert out["Tech Elective"] == {"type": "select", "pool": {"include": [{"codes": ["CE 476", "CE 576"], "bundles": [["PY 205", "PY 206"]]}]}, "min_credits": 6}
    assert out["Mystery Elective"]["pool"]["include"][0]["by_approval"] and any("Mystery Elective" in x for x in built()["ambiguities"])
    assert "Unrelated" in out and not any("GEP" in n for n in out)


def test_names_of_electives():
    assert words("Technical Electives") == words("Tech Elective") and words("Soil Science & Lab") == words("Soil Science and Labs") != words("Math Elective")


def test_a_page_with_a_differently_named_tab_is_read():
    page = '<html><head><title>Biochemistry (BS) &lt; NC State</title></head><body><div id="textcontainer">About</div>' + GRID.replace("planrequirementstext", "programrequirementstext") + "</body></html>"
    p = get_school("ncsu").make_adapter("").parse_program("https://catalog.ncsu.edu/undergraduate/x/y/biochemistry-bs/", page)
    assert [b["kind"] for b in p.blocks][:2] == ["heading", "plan"]


def test_rereads_replace_only_the_rules_they_were_made_from():
    old = {"sections": [{"name": "A", "root": {"type": "course", "code": "AB 100"}}]}
    new = {"sections": [{"name": "B", "root": {"type": "course", "code": "CD 200"}}]}
    fixes = {"rereads": {"x": {"for": stable_hash(old), "rules": new}}}
    assert apply_fixes("x", old, fixes)["sections"][0]["name"] == "B"
    later = {**old, "confidence": "high"}
    assert apply_fixes("x", later, fixes) == later and apply_fixes("y", old, fixes) == old


def test_shipped_rereads_are_valid_and_hold_the_core_courses():
    again = get_school("ncsu").rule_fixes["2026-27"]["rereads"]
    assert len(again) == 41
    for slug, x in again.items():
        ProgramRequirements.model_validate(x["rules"])
    me = json.dumps(again["mechanical-engineering-bs"]["rules"])
    assert all(f'"{c}"' in me for c in ("MAE 201", "MAE 416", "MA 341", "ISE 311")) and "ENG 202\"" not in me
