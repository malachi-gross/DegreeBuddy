"""Course import: file formats, term and grade detection, and what starts unchecked. Sample files are generated here, not stored."""
import io
from datetime import date
import pytest
from degreebuddy.importer import ImportProblem, extract, parse
from degreebuddy.importer.parse import parse_term

TODAY = date(2026, 12, 21)


def rows(name: str, data: bytes):
    return {r.code: r for r in parse([extract(name, data)], today=TODAY)}


def test_term_formats():
    assert parse_term("Fall 2026") == ("fall", 2026)
    assert parse_term("SPRING SEMESTER 2025") == ("spring", 2025)
    assert parse_term("2024 Summer") == ("summer", 2024)
    assert parse_term("FA26") == ("fall", 2026)
    assert parse_term("SP 2025") == ("spring", 2025)
    assert parse_term("202508") == ("fall", 2025)
    assert parse_term("Intro to Programming") is None


def test_plain_list_with_term_headings():
    text = b"Fall 2026\nCOMP 110  Intro to Programming\nMATH 231\n\nSpring 2027\nCOMP 210, MATH 232\n"
    r = rows("list.txt", text)
    assert set(r) == {"COMP 110", "MATH 231", "COMP 210", "MATH 232"}
    assert r["COMP 110"].season == "fall" and r["COMP 110"].year == 2026 and r["COMP 110"].title == "Intro to Programming"
    assert r["MATH 232"].year == 2027 and all(x.include for x in r.values())
    assert r["COMP 210"].status == "planned"          # after TODAY
    assert r["COMP 110"].status == "in_progress"      # Fall 2026 is the current term on TODAY


def test_transcript_grades_credits_and_status():
    text = (b"Fall 2023\nCOMP 110 Intro to Programming 3.00 A\nMATH 231 Calculus I 4.00 B+\nPSYC 101 General Psychology 3.00 W\n"
            b"Spring 2024\nCOMP 210 Data Structures 3.00 F\nENGL 105 English Composition TR 3.00\nFall 2026\nCOMP 211 Systems 3.00 IP\n")
    r = rows("t.txt", text)
    assert r["COMP 110"].status == "completed" and r["COMP 110"].grade == "A" and r["COMP 110"].credits == 3.0
    assert r["MATH 231"].grade == "B+" and r["MATH 231"].credits == 4.0
    assert r["PSYC 101"].status == "withdrawn" and not r["PSYC 101"].include
    assert r["COMP 210"].status == "failed" and not r["COMP 210"].include
    assert r["ENGL 105"].credit_source == "transfer" and r["ENGL 105"].status == "completed"
    assert r["COMP 211"].status == "in_progress"


def test_degree_audit_separates_taken_from_still_needed():
    text = (b"Degree Audit  Computer Science B.S.\nCompleted Courses\nFall 2023\nCOMP 110 Intro to Programming 3.00 A\n"
            b"Still Needed\nCOMP 301 Foundations of Programming\nChoose one: COMP 410 or COMP 411\nGeneral Education\nSee page 3 of 9\n")
    r = rows("audit.txt", text)
    assert r["COMP 110"].include
    assert not r["COMP 301"].include and "still_needed" in r["COMP 301"].flags
    assert not r["COMP 410"].include and "one_of_several" in r["COMP 410"].flags
    assert "PAGE 3" not in r


def test_false_positives_are_ignored():
    r = rows("x.txt", b"Fall 2026\nPage 101 of 200\nCall 919 962 1234\nTotal 120 credits\nFA 2026\nMATH 231\n")
    assert set(r) == {"MATH 231"}


def test_csv_with_header():
    csv = b"Term,Course,Title,Credits,Grade\nFall 2023,COMP 110,Intro,3,A\nSpring 2024,MATH 232,Calculus II,4,C-\nSpring 2024,PHIL 101,Ethics,3,NP\n"
    r = rows("t.csv", csv)
    assert r["COMP 110"].grade == "A" and r["COMP 110"].credits == 3.0 and r["COMP 110"].season == "fall"
    assert r["MATH 232"].grade == "C-" and r["PHIL 101"].status == "failed"


def test_csv_subject_and_number_columns_and_status_column():
    csv = b"Subject;Catalog Nbr;Term;Status\nCOMP;110;Fall 2027;Planned\nMATH;231;Fall 2027;planned\n"
    r = rows("t.csv", csv)
    assert set(r) == {"COMP 110", "MATH 231"} and r["COMP 110"].status == "planned"


def _xlsx(sheets: dict[str, list[list]]) -> bytes:
    from openpyxl import Workbook
    wb = Workbook(); wb.remove(wb.active)
    for name, data in sheets.items():
        ws = wb.create_sheet(name)
        for row in data:
            ws.append(row)
    buf = io.BytesIO(); wb.save(buf)
    return buf.getvalue()


def test_xlsx_headed_table_with_year_column():
    data = _xlsx({"Courses": [["My transcript"], [], ["Course", "Semester", "Year", "Grade", "Hours"], ["COMP 110", "Fall", 2023, "A", 3], ["COMP110", "Spring", 2024, "B", 3.0]]})
    r = rows("t.xlsx", data)
    assert r["COMP 110"].season == "fall" or r["COMP 110"].season == "spring"
    assert len(r) == 1                                  # the duplicate COMP 110 collapses to one row
    assert r["COMP 110"].credits == 3.0


def test_xlsx_four_year_grid_with_term_columns():
    data = _xlsx({"Plan": [["Fall 2026", "Spring 2027"], ["COMP 110", "COMP 210"], ["MATH 231", "MATH 232"], ["ENGL 105", None]]})
    r = rows("plan.xlsx", data)
    assert (r["COMP 110"].season, r["COMP 110"].year) == ("fall", 2026)
    assert (r["MATH 232"].season, r["MATH 232"].year) == ("spring", 2027)
    assert (r["ENGL 105"].season, r["ENGL 105"].year) == ("fall", 2026)


def test_xlsx_sheet_per_term():
    data = _xlsx({"Fall 2026": [["COMP 110"], ["MATH 231"]], "Spring 2027": [["COMP 210"]]})
    r = rows("t.xlsx", data)
    assert r["COMP 210"].year == 2027 and r["COMP 110"].year == 2026


def test_docx_paragraphs_and_tables():
    import docx
    d = docx.Document(); d.add_paragraph("Fall 2026"); d.add_paragraph("COMP 110 Intro to Programming")
    t = d.add_table(rows=2, cols=3); t.cell(0, 0).text = "Course"; t.cell(0, 1).text = "Grade"; t.cell(0, 2).text = "Term"
    t.cell(1, 0).text = "MATH 231"; t.cell(1, 1).text = "A"; t.cell(1, 2).text = "Spring 2024"
    buf = io.BytesIO(); d.save(buf)
    r = rows("t.docx", buf.getvalue())
    assert r["COMP 110"].year == 2026 and r["MATH 231"].grade == "A" and r["MATH 231"].year == 2024


def _pdf(lines: list[str]) -> bytes:
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=letter); y = 750
    for ln in lines:
        c.drawString(50, y, ln); y -= 16
        if y < 50:
            c.showPage(); y = 750
    c.save()
    return buf.getvalue()


def test_pdf_transcript():
    data = _pdf(["Unofficial Transcript", "Fall 2023", "COMP 110 Intro to Programming 3.00 A", "MATH 231 Calculus I 4.00 B+", "Spring 2024", "COMP 210 Data Structures 3.00 A-", "Page 1 of 1"])
    r = rows("transcript.pdf", data)
    assert set(r) == {"COMP 110", "MATH 231", "COMP 210"}
    assert r["COMP 210"].grade == "A-" and r["COMP 210"].year == 2024 and r["COMP 210"].status == "completed"


def test_pdf_without_text_is_explained():
    from reportlab.pdfgen import canvas
    buf = io.BytesIO(); c = canvas.Canvas(buf); c.rect(10, 10, 100, 100); c.save()
    with pytest.raises(ImportProblem) as e:
        extract("scan.pdf", buf.getvalue())
    assert e.value.code == "scanned"


def test_unsupported_and_empty_files():
    for name, data, code in [("a.txt", b"", "empty"), ("old.xls", b"\xd0\xcf\x11\xe0" + b"0" * 20, "unsupported"), ("p.png", b"\x89PNG" + b"0" * 20, "scanned"), ("big.txt", b"x" * (10 * 1024 * 1024 + 1), "too_big")]:
        with pytest.raises(ImportProblem) as e:
            extract(name, data)
        assert e.value.code == code


def test_utf16_and_cp1252_text():
    assert "COMP 110" in rows("a.txt", "COMP 110 Introduction\n".encode("utf-16"))
    assert "COMP 110" in rows("b.txt", "COMP 110 Café Programming\n".encode("cp1252"))


# ---- the API route
from fastapi.testclient import TestClient            # noqa: E402
from degreebuddy.tests.test_api import client_and_ids  # noqa: E402,F401


def test_import_endpoint_matches_catalog_and_flags(client_and_ids):
    client, eid = client_and_ids
    body = b"Fall 2023\nCOMP 110 Intro Programming 3.00 A\nCOMP 999 Mystery Course 3.00 B\nMATH 100 Pre-Calculus 3.00 W\n"
    res = client.post(f"/editions/{eid}/import", files=[("files", ("t.txt", body, "text/plain"))])
    assert res.status_code == 200
    j = res.json()
    by = {r["as_written"]: r for r in j["rows"]}
    assert by["COMP 110"]["match"]["title"] == "Intro Programming" and by["COMP 110"]["include"]
    assert "not_in_catalog" in by["COMP 999"]["flags"] and not by["COMP 999"]["include"] and by["COMP 999"]["match"] is None
    assert by["MATH 100"]["status"] == "withdrawn" and not by["MATH 100"]["include"]
    assert j["files"][0]["ok"] and j["files"][0]["rows"] == 3


def test_import_endpoint_reports_bad_files_without_failing_the_rest(client_and_ids):
    client, eid = client_and_ids
    files = [("files", ("empty.txt", b"", "text/plain")), ("files", ("ok.csv", b"Course,Grade\nCOMP 110,A\nCOMP 210,B\n", "text/csv"))]
    j = client.post(f"/editions/{eid}/import", files=files).json()
    assert [f["ok"] for f in j["files"]] == [False, True]
    assert {r["code"] for r in j["rows"]} == {"COMP 110", "COMP 210"}


def test_import_endpoint_limits(client_and_ids):
    client, eid = client_and_ids
    assert client.post("/editions/9999/import", files=[("files", ("a.txt", b"COMP 110", "text/plain"))]).status_code == 404
    many = [("files", (f"{i}.txt", b"COMP 110", "text/plain")) for i in range(6)]
    assert client.post(f"/editions/{eid}/import", files=many).status_code == 422


# ---- a UNC-style audit: two columns, "YYYY Spr" terms, exam/placement grades, requirement headings that mention courses
TRACKER_LEFT = ["Satisfied: First-Year Foundations", "∆ Satisfied: ENGL 105 or ENGL 105i", "· Courses: 1 required, 1 taken, 0 needed",
                "ENGL 105 ENG COMP & RHETORIC 3.00 2025 Spr A", "∆ Satisfied: COMP 210 (C or Higher)", "COMP 210 ANALYSIS OF DATA 3.00 2025 Spr A",
                "STRUCTURE", "∆ Not Satisfied: ASTR 102/100L (C or Higher)", "· Courses: 2 required, 0 taken, 2 needed",
                "∆ Satisfied: COMP 283, MATH 381, or STOR 315 (C or Higher)", "COMP 283 DISCRETE STRUCTURES 3.00 2024 Fall A",
                "Not Satisfied: In-Progress Courses", "COMP 455 MODELS: LANGS/COMPN 3.00 2027 Spr", "YAP 306 STDY IN ENGLAND 12.00 2026 Fall"]
TRACKER_RIGHT = ["∆ Satisfied: Quantitative Reasoning", "MATH 231 CALC FUNC ONE VAR I 4.00 2024 Fall BE", "HEBR 203 INTERMEDIATE MODERN 0.00 2024 Fall PL",
                 "IDST 101 COLLEGE THRIVING 1.00 2024 Fall PS", "MATH 233 MULTI VARI CALC I 2.00 2024 Fall TR", "Electives",
                 "MATH ---- MATH GENERAL ELECTIVE 1.00 2024 Fall TR", "∆ Satisfied: Campus Life", "Resume BLITZ! - Week 1 0.00 2025-01-15"]


def _two_column_pdf() -> bytes:
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=letter); c.setFont("Helvetica", 8)
    for col, lines in ((40, TRACKER_LEFT * 3), (330, TRACKER_RIGHT * 3)):      # repeated so the page has enough text to look like a report
        y = 740
        for ln in lines:
            c.drawString(col, y, ln.replace("∆", ">").replace("·", "-")); y -= 12
    c.save()
    return buf.getvalue()


def test_two_column_audit_pdf_is_read_column_by_column():
    r = rows("tracker.pdf", _two_column_pdf())
    taken = {k for k, v in r.items() if v.include}
    assert taken == {"ENGL 105", "COMP 210", "COMP 283", "COMP 455", "YAP 306", "MATH 231", "HEBR 203", "IDST 101", "MATH 233"}
    assert (r["COMP 210"].season, r["COMP 210"].year, r["COMP 210"].grade, r["COMP 210"].credits) == ("spring", 2025, "A", 3.0)
    assert r["COMP 210"].title == "ANALYSIS OF DATA"
    assert r["MATH 231"].credit_source == "by_exam" and r["HEBR 203"].credit_source == "by_exam" and r["MATH 233"].credit_source == "transfer"
    assert r["IDST 101"].status == "completed" and r["COMP 455"].status == "planned" and r["YAP 306"].status == "in_progress"
    for ref in ("ASTR 102", "MATH 381", "STOR 315"):
        assert ref in r and not r[ref].include and "requirement_heading" in r[ref].flags
    assert "MATH ----" not in r


def test_summary_table_terms_do_not_leak_into_other_rows():
    text = b"Undergraduate Career 2024 Fall Minimum 45 Hours\n2024 Fall\nSatisfied: COMP 455\nCOMP 301 DATA 3.00 2025 Fall A\n"
    r = rows("a.txt", text)
    assert not r["COMP 455"].include and r["COMP 455"].term_label is None
    assert r["COMP 301"].include
