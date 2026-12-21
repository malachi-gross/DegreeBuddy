import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateTable
from degreebuddy.db.models import Base, CatalogEdition, Course, CourseAlias, RequisiteRule, School


def _edition(s):
    school = School(slug="x", name="X U")
    s.add(school); s.flush()
    ed = CatalogEdition(school_id=school.id, label="2026-27")
    s.add(ed); s.flush()
    return ed


def _course(ed, code="COMP 110"):
    subj, num = code.split()
    return Course(edition_id=ed.id, code=code, subject=subj, number=num, title="t", credits_min=3, credits_max=3, content_hash="h")


def test_postgres_ddl_uses_jsonb_and_compiles():
    ddl = "\n".join(str(CreateTable(t).compile(dialect=postgresql.dialect())) for t in Base.metadata.sorted_tables)
    assert "JSONB" in ddl and "CREATE TABLE course" in ddl


def test_course_code_unique_per_edition(session):
    ed = _edition(session)
    session.add(_course(ed)); session.commit()
    session.add(_course(ed)); 
    with pytest.raises(IntegrityError):
        session.commit()


def test_same_code_allowed_in_different_editions(session):
    ed = _edition(session)
    ed2 = CatalogEdition(school_id=ed.school_id, label="2027-28"); session.add(ed2); session.flush()
    session.add_all([_course(ed), _course(ed2)]); session.commit()


def test_deleting_course_cascades_rules_and_aliases(session):
    ed = _edition(session)
    c = _course(ed); session.add(c); session.flush()
    session.add(RequisiteRule(course_id=c.id, rules={}, confidence="high", parser="t", input_hash="h"))
    session.add(CourseAlias(edition_id=ed.id, course_id=c.id, code="MATH 110", kind="same_as"))
    session.commit()
    session.delete(c); session.commit()
    assert session.query(RequisiteRule).count() == 0 and session.query(CourseAlias).count() == 0
