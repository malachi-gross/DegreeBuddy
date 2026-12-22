"""CatalogCache: concurrent first requests share one build, and an expired view is served at once while it is rebuilt in the background."""
import threading
import time
import pytest
from degreebuddy.api.student_routes import CatalogCache
from degreebuddy.db.models import School
from degreebuddy.db.session import make_session_factory
from degreebuddy.engine import CatalogView
from degreebuddy.ingest import publish, review, rules_stage
from degreebuddy.tests.dbutil import test_engine
from degreebuddy.tests.test_pipeline import ingest, static


@pytest.fixture()
def factory_and_edition(tmp_path):
    factory = make_session_factory(test_engine(f"{tmp_path}/cache.db"))
    with factory() as s:
        _, ed, _ = ingest(s)
        rules_stage.parse_rules(s, ed, static()); review.evaluate_review(s, ed); publish.publish_edition(s, ed.id)
        eid = ed.id
    return factory, eid


@pytest.fixture()
def counted(monkeypatch):
    calls = {"n": 0}
    real = CatalogView.from_db.__func__

    def slow(cls, *a, **k):
        calls["n"] += 1
        time.sleep(0.15)
        return real(cls, *a, **k)
    monkeypatch.setattr(CatalogView, "from_db", classmethod(slow))
    return calls


def test_concurrent_first_requests_build_once(factory_and_edition, counted):
    factory, eid = factory_and_edition
    cache, got = CatalogCache(), []

    def ask():
        with factory() as s:
            got.append(cache.get(s, eid))
    ts = [threading.Thread(target=ask) for _ in range(5)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert counted["n"] == 1 and len({id(v) for v in got}) == 1


def test_an_expired_view_is_served_at_once_and_rebuilt_behind(factory_and_edition, counted):
    factory, eid = factory_and_edition
    cache = CatalogCache(ttl=0.05)
    with factory() as s:
        first = cache.get(s, eid)
        time.sleep(0.1)                                   # now older than the ttl
        t0 = time.monotonic()
        again = cache.get(s, eid)
        assert time.monotonic() - t0 < 0.1 and again is first       # no waiting for the rebuild
        for _ in range(60):                               # the background rebuild lands
            time.sleep(0.05)
            if counted["n"] >= 2 and not cache._refreshing:
                break
        assert counted["n"] == 2 and cache.get(s, eid) is not first


def test_an_unknown_edition_is_not_cached(factory_and_edition):
    from fastapi import HTTPException
    factory, _ = factory_and_edition
    with factory() as s:
        with pytest.raises(HTTPException):
            CatalogCache().get(s, 999)
