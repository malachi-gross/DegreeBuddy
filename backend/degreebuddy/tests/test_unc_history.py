"""The UNC Historical Course Record reader, against HTML shaped like the real page (three row layouts: with subject, with number, section only)."""
import tempfile
import pytest
from degreebuddy.db.models import School
from degreebuddy.db.session import make_session_factory
from degreebuddy.offerings.store import compute_patterns, ingest_source
from degreebuddy.schools.unc.history import UNCHistoryError, UNCHistorySource, csrf_token, parse_results, parse_subjects
from degreebuddy.tests.dbutil import test_engine

HEADS = ["2026 Fall", "2026 Spring", "2025 Fall", "2025 Spring", "2024 Fall", "2024 Spring", "2023 Fall", "2023 Spring", "2022 Fall", "2022 Spring"]


def tds(*cells): return "<tr>" + "".join(f"<td>{c}</td>" for c in cells) + "</tr>"
def runs(*terms): return [("1" if h in terms else "") for h in HEADS]


def page(rows, heads=HEADS, found=1):
    th = "".join(f'<th class="term-desc">{h}</th>' for h in heads)
    return (f'<html><body><span>Found <strong>{found}</strong> course(s)</span><table id="results-table"><thead><tr><th>Subject</th><th>Catalog Number</th>'
            f"<th>Same As</th><th>Class Section</th><th>Description</th>{th}</tr></thead><tbody>{''.join(rows)}</tbody></table></body></html>")


COMP = page([
    tds("<strong>COMP</strong>", "<strong>----</strong>", "", "01G", "COMP GENERAL ELECTIVE", *runs("2023 Spring")),     # 15 cells, placeholder number
    tds("110", "", "001", "INTRO PROGRAMMING", *runs(*HEADS)),                                                           # 14 cells
    tds("", "002", "INTRO PROGRAMMING", *runs(*HEADS[:5])),                                                              # 13 cells: another section of COMP 110
    tds("110H", "", "001", "INTRO PROGRAMMING", *runs("2026 Spring")),
    tds("423", "", "001", "FOUNDATION SOFTWARE ENGINEER", *runs("2026 Spring")),
    tds("447", "PHYS 447", "001", "QUANTUM COMPUTING", *runs("2025 Fall")),
    tds("", "002", "QUANTUM COMPUTING", *runs("2025 Fall")),
    tds("993", "", "110", "DOCT RESEARCH AND DISSERTATION", *runs("2024 Spring")),
])


def json_page(subjects='["COMP"]'):
    return (f'<html><script type="application/json" id="json_subjects">{subjects}</script>'
            '<form><input type="hidden" name="csrfmiddlewaretoken" value="tok123"></form></html>')


def test_parse_results_reads_the_three_row_layouts_and_checks_every_term():
    res = parse_results(COMP, "COMP")
    assert sorted(res) == sorted(h.split()[0] + "-" + h.split()[1].lower() for h in HEADS)
    assert {(r.course_code, r.section_number) for r in res["2026-fall"]} == {("COMP 110", "001"), ("COMP 110", "002")}
    assert {r.course_code for r in res["2026-spring"]} == {"COMP 110", "COMP 110H", "COMP 423"}
    assert "COMP 423" not in {r.course_code for t, rows in res.items() if t != "2026-spring" for r in rows}      # ran once
    assert all("----" not in r.course_code and not r.course_code.endswith("01G") for rows in res.values() for r in rows)    # placeholder skipped
    quantum = [r for r in res["2025-fall"] if r.course_code == "COMP 447"]
    assert len(quantum) == 2 and quantum[0].cross_listed == ["PHYS 447"]
    assert [r.course_code for r in res["2024-spring"] if r.course_code == "COMP 993"] == ["COMP 993"]     # section "110" is not a course number


def test_the_roadmap_cases_come_out_right_end_to_end():
    src = UNCHistorySource(["COMP"], spacing=0, sleep=lambda s: None, fetch=lambda url, form: json_page() if form is None else COMP)
    with tempfile.TemporaryDirectory() as d:
        with make_session_factory(test_engine(f"{d}/u.db"))() as s:
            sc = School(slug="unc", name="UNC", config={}); s.add(sc); s.commit()
            out = ingest_source(s, sc, src)
            assert -1 not in out.values() and len(out) == 10
            pats = compute_patterns(s, sc)
    assert pats["COMP 110"].label == "every-term"
    assert pats["COMP 423"].label == "new"                       # once, Spring 2026
    assert "COMP 487" not in pats                                # never appeared (the catalog-backed recompute labels it no-recent-record)
    assert pats["COMP 447"].fall_count == 1


def test_subject_list_and_token_are_read_from_the_page():
    assert parse_subjects(json_page()) == ["COMP"] and csrf_token(json_page()) == "tok123"
    with pytest.raises(UNCHistoryError):
        parse_subjects("<html></html>")
    with pytest.raises(UNCHistoryError):
        csrf_token("<html></html>")


def test_a_layout_change_is_an_error_not_an_empty_schedule():
    with pytest.raises(UNCHistoryError):
        parse_results("<html><body>maintenance</body></html>", "COMP")
    with pytest.raises(UNCHistoryError):
        parse_results(page([tds("110", "", "001", "X", "1")]), "COMP")                         # wrong number of cells
    with pytest.raises(UNCHistoryError):
        parse_results(page([], heads=["Fall 2026"]), "COMP")                                   # header is not a term
    assert parse_results('<html>Found <strong>0</strong> course(s)</html>', "ZZZZ") == {}
    assert parse_results('<html><h1 class="text-center text-muted">No results found.<br /> Try adjusting your search filters above.</h1></html>', "EXPR") == {}


def test_a_failing_subject_fails_the_whole_read_after_retries():
    calls = []
    def fetch(url, form):
        if form is None:
            return json_page('["COMP","MATH"]')
        calls.append(form["subject"])
        if form["subject"] == "MATH":
            raise UNCHistoryError("HTTP 503")
        return COMP
    src = UNCHistorySource(spacing=0, retries=3, sleep=lambda s: None, fetch=fetch)
    with pytest.raises(UNCHistoryError, match="MATH failed after 3 tries"):
        src.terms()
    assert calls.count("MATH") == 3 and calls.count("COMP") == 1


def test_requests_are_spaced_and_use_the_form_the_page_expects():
    sent, waits = [], []
    def fetch(url, form):
        sent.append(form)
        return json_page() if form is None else COMP
    src = UNCHistorySource(["COMP", "MATH"], spacing=1.2, sleep=waits.append, fetch=fetch)
    assert src.terms()[0] == "2022-spring" and src.terms()[-1] == "2026-fall"
    assert waits == [1.2, 1.2]                                       # one pause before every subject request
    assert sent[1] == {"csrfmiddlewaretoken": "tok123", "subject": "COMP", "course_number": "", "academic_year": "", "term_types": "Fall,Spring", "measure": "0", "filter-submit": ""}
    with pytest.raises(UNCHistoryError):
        src.fetch_sections("2030-fall")
