"""Offline (agent-written) rule parsing: export, validate, load. No API key involved."""
import json
from degreebuddy.db.models import Course, Program
from degreebuddy.ingest import offline
from degreebuddy.tests.demo_school import PROG_RULE, REQ_210_V1
from degreebuddy.tests.test_pipeline import ingest


def test_export_validate_load_requisites_and_programs(session, tmp_path):
    _, ed, _ = ingest(session)
    n = offline.export_requisites(session, ed, tmp_path / "in")
    batch = json.loads((tmp_path / "in" / "batch_000.json").read_text())
    assert n == 1 and len(batch) == 1 and batch[0]["example_course"] == "COMP 210"

    out = tmp_path / "out"; out.mkdir()
    (out / "result_000.json").write_text(json.dumps({batch[0]["id"]: REQ_210_V1, "bogus": {"root": {"type": "nope"}}}))
    r = offline.load_requisites(session, ed, out, "agent:test")
    assert r["valid_results"] == 1 and list(r["invalid_results"]) == ["bogus"]    # invalid output is reported, never loaded
    rule = session.query(Course).filter_by(edition_id=ed.id, code="COMP 210").one().requisite_rule
    assert rule.parser == "agent:test"
    assert offline.export_requisites(session, ed, tmp_path / "in2") == 0          # nothing left to parse

    progs = tmp_path / "progs"; progs.mkdir()
    (progs / "cs-major.json").write_text(json.dumps(PROG_RULE))
    (progs / "broken.json").write_text(json.dumps({"sections": "x"}))
    r = offline.load_programs(session, ed, progs, "agent:test")
    assert r["valid_results"] == 1 and "broken" in r["invalid_results"]
    p = session.query(Program).filter_by(edition_id=ed.id, slug="cs-major").one()
    assert p.rule.parser == "agent:test"
