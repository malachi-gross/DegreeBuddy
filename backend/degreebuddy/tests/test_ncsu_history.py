"""NC State's Class Search reader, against real rows saved from the site (CSC 110 and CSC 116, instructors removed) and small hand-made pages."""
import json
from pathlib import Path
import pytest
from degreebuddy.schools.ncsu.history import (NCSUHistoryError, NCSUHistorySource, parse_search, parse_subjects, parse_term_menu, strm_to_term, term_to_strm)

SAMPLE = (Path(__file__).parent / "fixtures" / "ncsu_search_sample.html").read_text()


def answer(html, strm="2268"):
    return json.dumps({"html": html, "json": {"inputs": {"term": strm}}})


def test_term_codes_round_trip_and_summers_are_ignored():
    assert strm_to_term("2268") == "2026-fall" and strm_to_term("2271") == "2027-spring" and strm_to_term("2231") == "2023-spring"
    assert strm_to_term("2266") is None and strm_to_term("2277") is None and strm_to_term("1234") is None
    assert term_to_strm("2026-fall") == "2268" and term_to_strm("2027-spring") == "2271"


def test_sections_from_real_rows():
    rows = parse_search(answer(SAMPLE), "CSC")
    by = {(r.course_code, r.section_number): r for r in rows}
    lec = by[("CSC 110", "001")]
    assert lec.component == "lecture" and lec.mode == "in-person" and lec.status == "open"
    assert lec.meetings == [{"days": [0, 2], "start": "13:30", "end": "14:45"}]               # Monday and Wednesday, 1:30 to 2:45 PM
    online = by[("CSC 116", "601")]
    assert online.meetings == [] and online.mode == "online"                                    # TBD is "no fixed time", not a conflict
    assert all(r.available is None and r.total is None for r in rows)                          # seats are deliberately not stored
    assert {r.component for r in rows} <= {"lecture", "lab", "discussion", "other"}


def test_error_answers_are_errors_never_an_empty_subject():
    err = json.dumps({"html": "<section><h2>Error: No Data Returned</h2></section>", "error": {"status": "This search requires a valid subject"}, "json": {}})
    with pytest.raises(NCSUHistoryError):
        parse_search(err, "")
    with pytest.raises(NCSUHistoryError):
        parse_search(answer('<section class="course" id="X"><h1>nonsense</h1></section>'), "X")


MENU = ('<html><select id="strm"><option value="2277">2027 Summer Term 2</option><option value="2271" selected="selected">2027 Spring Term</option>'
        '<option value="2268">2026 Fall Term</option><option value="2266">2026 Summer Term 1</option>' +
        "".join(f'<option value="2{y}{s}">20{y} {n} Term</option>' for y in range(15, 27) for s, n in (("1", "Spring"), ("8", "Fall")) if not (y == 26 and s == "8")) +
        '</select><input type="hidden" id="current_strm" value="2271"></html>')


def test_menu_and_term_selection():
    terms, current = parse_term_menu(MENU)
    assert current == "2271" and terms["2026-fall"] == "2268" and "2026-summer" not in terms
    src = NCSUHistorySource(sleep=lambda s: None, fetch=lambda p, f: MENU)
    ts = src.terms()
    assert ts[-1] == "2027-spring" and "2026-fall" in ts and "2022-fall" in ts and "2022-spring" in ts          # five falls, five springs, and the announced term
    assert "2021-fall" not in ts and "2021-spring" not in ts and len(ts) == 11
    assert src.is_announced("2027-spring") and not src.is_announced("2026-fall")


def test_a_term_is_read_subject_by_subject_and_checked_for_the_right_term():
    sent = []
    def fetch(path, form):
        sent.append((path, form and form.get("subject")))
        if path == "index.php": return MENU
        if path == "subjects.php": return json.dumps({"subj_js": json.dumps(["CSC - Computer Science", "MA - Mathematics"])})
        return answer(SAMPLE, form["term"])
    waits = []
    src = NCSUHistorySource(sleep=waits.append, spacing=1.2, fetch=fetch)
    rows = src.fetch_sections("2026-fall")
    assert [s for p, s in sent if p == "search.php"] == ["CSC", "MA"] and len(rows) > 10
    assert waits == [1.2, 1.2, 1.2]                                                                  # every request after the menu is spaced
    def wrong_term(path, form):
        return fetch(path, form) if path != "search.php" else answer(SAMPLE, "2271")
    with pytest.raises(NCSUHistoryError, match="answer says 2271"):
        NCSUHistorySource(sleep=lambda s: None, fetch=wrong_term).fetch_sections("2026-fall")
    with pytest.raises(NCSUHistoryError):
        src.fetch_sections("2030-fall")


def test_failures_retry_then_fail_the_term_and_empty_terms_are_errors():
    calls = []
    def flaky(path, form):
        if path == "index.php": return MENU
        if path == "subjects.php": return json.dumps({"subj_js": json.dumps(["CSC - X"])})
        calls.append(1); raise NCSUHistoryError("HTTP 503")
    with pytest.raises(NCSUHistoryError, match="failed after 3 tries"):
        NCSUHistorySource(sleep=lambda s: None, fetch=flaky).fetch_sections("2026-fall")
    assert len(calls) == 3
    empty = lambda path, form: MENU if path == "index.php" else json.dumps({"subj_js": "[]"}) if path == "subjects.php" else answer("")
    with pytest.raises(NCSUHistoryError, match="no sections"):
        NCSUHistorySource(sleep=lambda s: None, fetch=empty).fetch_sections("2026-fall")


def test_subject_list_parsing():
    assert parse_subjects(json.dumps({"subj_js": json.dumps(["AA - Advanced Analytics", "ACC - Accounting"])})) == ["AA", "ACC"]
    with pytest.raises(NCSUHistoryError):
        parse_subjects(json.dumps({"nothing": 1}))
