"""Can a student take course X in term T?"""
from __future__ import annotations
from degreebuddy.engine.catalog import CatalogView
from degreebuddy.engine.evaluate import Ctx, evaluate
from degreebuddy.engine.student import StudentRecord
from degreebuddy.engine.types import NodeResult, Status


def check_requisites(cat: CatalogView, student: StudentRecord, code: str, term: int) -> NodeResult:
    """Evaluate `code`'s requisites as of `term`. Never says SATISFIED unless the rule tree was understood and met."""
    info = cat.info(code)
    if info is None:
        return NodeResult("requisites", Status.UNKNOWN, code, text="course not in this catalog", notes=["unknown course"])
    reqs = cat.requisites_for(code)
    if reqs is None:
        if info.requisites_text.strip():
            return NodeResult("requisites", Status.UNKNOWN, code, text=info.requisites_text, notes=["requisites not parsed yet"])
        return NodeResult("requisites", Status.SATISFIED, code, text="no requisites")
    if reqs.root is None:
        if reqs.unparsed:
            return NodeResult("requisites", Status.UNKNOWN, code, text=reqs.unparsed, notes=["requisite text could not be machine-read"])
        return NodeResult("requisites", Status.SATISFIED, code, text="no requisites")
    ctx = Ctx(cat, student, at_term=term)
    # the course being checked must not satisfy its own requisites
    student = StudentRecord([e for e in student.enrollments if not (cat.rep(e.code) == cat.rep(code) and e.term == term)], student.profile, student.terms)
    ctx.student = student
    res = evaluate(reqs.root, ctx)
    if reqs.unparsed and res.status == Status.SATISFIED:
        res.status = Status.UNKNOWN
        res.notes.append(f"unread part of the requisites: {reqs.unparsed}")
    if reqs.confidence == "low" and res.status == Status.SATISFIED:
        res.notes.append("requisite parse has low confidence")
    return res
