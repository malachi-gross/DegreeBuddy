import pytest
from fastapi.testclient import TestClient
from degreebuddy.api.app import create_app
from degreebuddy.core.model import SectionRow
from degreebuddy.db.models import School
from degreebuddy.db.session import make_session_factory
from degreebuddy.ingest import publish, review, rules_stage
from degreebuddy.offerings.store import recompute_patterns, store_term
from degreebuddy.tests.dbutil import test_engine
from degreebuddy.tests.test_pipeline import ingest, static

TERMS = ["2021-fall", "2022-spring", "2022-fall", "2023-spring", "2023-fall", "2024-spring", "2024-fall", "2025-spring", "2025-fall", "2026-spring"]


@pytest.fixture()
def client_and_ids(tmp_path):
    factory = make_session_factory(test_engine(f"{tmp_path}/off_api.db"))
    with factory() as s:
        _, ed, _ = ingest(s)
        rules_stage.parse_rules(s, ed, static())
        review.evaluate_review(s, ed)
        publish.publish_edition(s, ed.id)
        sc = s.query(School).one()
        for t in TERMS:
            store_term(s, sc, t, [SectionRow(course_code="COMP 110", section_number="001"), SectionRow(course_code="MATH 100", section_number="001")], source="t")
        recompute_patterns(s, sc, {"COMP 110", "COMP 210", "MATH 100"})
        s.commit()
        eid = ed.id
    return TestClient(create_app(factory)), eid


def test_course_list_and_detail_carry_history_worded_as_history(client_and_ids):
    c, eid = client_and_ids
    items = {x["code"]: x for x in c.get(f"/editions/{eid}/courses").json()["items"]}
    assert items["COMP 110"]["offering"] == {"label": "every-term", "text": "Ran in 5 of the last 5 falls and 5 of the last 5 springs"}
    assert items["COMP 210"]["offering"]["label"] == "no-recent-record"
    d = c.get(f"/editions/{eid}/courses/comp 110").json()
    assert d["offering"]["label"] == "every-term"
    assert "will" not in d["offering"]["text"].lower()


def test_a_school_with_no_schedule_data_shows_nothing(tmp_path):
    factory = make_session_factory(test_engine(f"{tmp_path}/none.db"))
    with factory() as s:
        _, ed, _ = ingest(s)
        rules_stage.parse_rules(s, ed, static()); review.evaluate_review(s, ed); publish.publish_edition(s, ed.id)
        eid = ed.id
    c = TestClient(create_app(factory))
    assert all(x["offering"] is None for x in c.get(f"/editions/{eid}/courses").json()["items"])
    assert c.get(f"/editions/{eid}/courses/COMP 110").json()["offering"] is None
