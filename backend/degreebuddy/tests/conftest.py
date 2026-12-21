import pytest
from degreebuddy.db.session import make_session_factory
from degreebuddy.tests.dbutil import test_engine


@pytest.fixture()
def session():
    engine = test_engine()
    with make_session_factory(engine)() as s:
        yield s
    engine.dispose()
