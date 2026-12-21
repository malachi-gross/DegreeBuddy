"""Test engines: SQLite by default; real Postgres when TEST_DATABASE_URL is set (schema recreated per call)."""
import os
from degreebuddy.db.models import Base
from degreebuddy.db.session import make_engine


def test_engine(sqlite_path: str | None = None):
    url = os.getenv("TEST_DATABASE_URL")
    if url:
        engine = make_engine(url)
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
        return engine
    engine = make_engine(f"sqlite:///{sqlite_path}" if sqlite_path else "sqlite://")
    Base.metadata.create_all(engine)
    return engine
test_engine.__test__ = False  # not a pytest test
