import json
import pytest
from degreebuddy.core.rules import Requisites
from degreebuddy.db.models import Course, CatalogEdition, ParseCache, Program, RawPage, RequisiteRule, ReviewItem, School
from degreebuddy.ingest import crawl, diff, load, parse, publish, review, rules_stage
from degreebuddy.ingest.parsers import AnthropicRuleParser, ParseResult, StaticParser
from degreebuddy.tests.demo_school import DEMO, FakeFetcher, PROG_RULE, REQ_210_V1, REQ_210_V2


def ingest(session, version=1):
    run = crawl.crawl(session, DEMO, FakeFetcher(version))
    parsed = parse.parse_run(session, DEMO, run.id)
    ed, stats = load.load_edition(session, DEMO, parsed, run.id)
    return run, ed, stats


def static(req=REQ_210_V1):
    return StaticParser(requisites={"COMP 210": req}, programs={"cs-major": PROG_RULE})


def test_crawl_snapshots_raw_pages(session):
    run, _, _ = ingest(session)
    assert run.status == "ok" and session.query(RawPage).filter_by(crawl_run_id=run.id).count() == 3


def test_load_courses_programs_and_is_idempotent(session):
    _, ed, st = ingest(session)
    assert (st.courses_added, st.programs_added) == (3, 1)
    c = session.query(Course).filter_by(edition_id=ed.id, code="COMP 210").one()
    assert c.credits_min == 3 and "COMP 110" in c.requisites_text
    _, ed2, st2 = ingest(session)           # same content again
    assert ed2.id == ed.id and st2.courses_added == 0 and st2.courses_updated == 0 and st2.unchanged == 4


def test_full_flow_review_blocks_then_publish(session):
    _, ed, _ = ingest(session)
    out = review.evaluate_review(session, ed)
    assert out["open"]["blocking"] == 2                      # COMP 210 and the program have no rules yet
    with pytest.raises(publish.PublishBlocked):
        publish.publish_edition(session, ed.id)
    st = rules_stage.parse_rules(session, ed, static())
    assert st.parsed == 2 and st.failed == 0
    out = review.evaluate_review(session, ed)
    assert out["open"] == {"blocking": 0, "warn": 0}         # clean parses: nothing to review
    assert out["auto_resolved"] == 2
    assert publish.publish_edition(session, ed.id).status == "published"


def test_parse_cache_prevents_repeat_llm_calls(session):
    _, ed, _ = ingest(session)
    calls = []
    class Counting(StaticParser):
        def parse_requisites(self, item):
            calls.append(item["code"]); return super().parse_requisites(item)
    p = Counting(requisites={"COMP 210": REQ_210_V1}, programs={"cs-major": PROG_RULE})
    rules_stage.parse_rules(session, ed, p)
    # wipe rule rows but keep the cache: re-parse must not call the parser again
    session.query(RequisiteRule).delete(); session.commit()
    st = rules_stage.parse_rules(session, ed, p)
    assert len(calls) == 1 and st.cached >= 1


def test_changed_requisite_text_reparses_and_diff_reports_it(session):
    _, ed, _ = ingest(session, version=1)
    rules_stage.parse_rules(session, ed, static(REQ_210_V1))
    review.approve_rule(session, ed.id, "course", "COMP 210", "advisor@demo.edu")
    # next catalog crawl changes the requisite; same edition label, so it updates the draft in place
    _, ed, st = ingest(session, version=2)
    assert st.courses_updated == 1
    rules_stage.parse_rules(session, ed, static(REQ_210_V2))
    rule = session.query(Course).filter_by(edition_id=ed.id, code="COMP 210").one().requisite_rule
    assert rule.status == "needs_review"                     # a human-approved rule whose source text changed is re-reviewed, not trusted
    assert rule.rules["root"]["type"] == "all_of"


def test_diff_between_editions(session):
    _, ed1, _ = ingest(session, version=1)
    session.query(CatalogEdition).filter_by(id=ed1.id).update({"label": "2025-26", "status": "published"}); session.commit()
    _, ed2, _ = ingest(session, version=2)
    d = diff.diff_editions(session, ed1.id, ed2.id)
    assert d["requisites_changed"] == ["COMP 210"] and d["courses"]["added"] == [] and d["courses"]["removed"] == []


def test_review_is_idempotent_and_dismissals_stick(session):
    _, ed, _ = ingest(session)
    bad = {"root": {"type": "course", "code": "COMP 999"}, "confidence": "medium", "ambiguities": ["check this"]}
    rules_stage.parse_rules(session, ed, static(bad))
    first = review.evaluate_review(session, ed)
    again = review.evaluate_review(session, ed)
    assert first["created"] >= 2 and again["created"] == 0
    reasons = {i.reason for i in session.query(ReviewItem).filter_by(edition_id=ed.id)}
    assert {"AMBIGUITIES", "DANGLING_REF"} <= reasons
    n = review.bulk_resolve(session, ed.id, "DANGLING_REF", "dismissed", "honors variants are fine", by="rev")
    assert n == 1
    review.evaluate_review(session, ed)                      # dismissal persists
    assert session.query(ReviewItem).filter_by(reason="DANGLING_REF").one().status == "dismissed"


def test_failed_parse_becomes_blocking_no_rule(session):
    _, ed, _ = ingest(session)
    fail = StaticParser(requisites={}, programs={"cs-major": PROG_RULE})
    failures = {}
    st = rules_stage.parse_rules(session, ed, fail, failures=failures)
    assert st.failed == 1 and ("course", "COMP 210") in failures
    assert review.evaluate_review(session, ed)["open"]["blocking"] == 1


class FakeClient:
    """Mimics anthropic.Anthropic().messages.create"""
    def __init__(self, replies):
        self.replies, self.calls = list(replies), []
        self.messages = self
    def create(self, **kw):
        self.calls.append(kw)
        text = self.replies.pop(0)
        return type("R", (), {"content": [type("B", (), {"type": "text", "text": text})()]})()


def test_anthropic_parser_retries_with_validation_feedback():
    good = json.dumps(REQ_210_V1)
    client = FakeClient(["Sure! {not json", json.dumps({"root": {"type": "course", "code": "bad code"}}), good])
    res = AnthropicRuleParser(client=client).parse_requisites({"code": "COMP 210", "title": "x", "requisites_text": "COMP 110"})
    assert res.payload["root"]["code"] == "COMP 110" and len(client.calls) == 3
    assert "failed validation" in client.calls[2]["messages"][-1]["content"]


def test_anthropic_parser_gives_up_after_retries():
    client = FakeClient(["nope"] * 5)
    res = AnthropicRuleParser(client=client, max_retries=1).parse_requisites({"code": "COMP 210", "requisites_text": "x"})
    assert res.payload is None and res.error and len(client.calls) == 2


def test_two_schools_coexist_with_same_course_code(session):
    ingest(session)
    from degreebuddy.core.model import Course as C
    from degreebuddy.ingest.parse import ParsedCatalog
    from degreebuddy.schools.base import SchoolConfig
    other = SchoolConfig(slug="other", name="Other U", catalog_year="2026-27", sitemap_url="x", make_adapter=lambda s: None)
    pc = ParsedCatalog(courses={"COMP 110": C(school_id="other", catalog_year="2026-27", code="COMP 110", subject="COMP", number="110", title="Different course", credits_min=4, credits_max=4)})
    load.load_edition(session, other, pc)
    titles = {c.title for c in session.query(Course).filter_by(code="COMP 110")}
    assert titles == {"Intro Programming", "Different course"} and session.query(School).count() == 2


def test_invalid_parser_payload_is_a_recorded_failure_not_a_crash(session):
    _, ed, _ = ingest(session)
    old_shape = {"root": {"type": "select", "pool": {"subjects": ["COMP"], "level_min": 400}, "min_courses": 1}}   # pre-v3 pool shape
    failures = {}
    st = rules_stage.parse_rules(session, ed, StaticParser(requisites={"COMP 210": old_shape}, programs={"cs-major": PROG_RULE}), failures=failures)
    assert st.failed == 1 and "invalid payload" in failures[("course", "COMP 210")]
    assert session.query(ParseCache).filter_by(kind="requisite").count() == 0   # poisoned entry not kept
    assert session.query(Course).filter_by(code="COMP 210").one().requisite_rule is None
