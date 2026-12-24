"""Stage 4: attach rule trees to courses and programs via a RuleParser, with caching and validation."""
from __future__ import annotations
from dataclasses import dataclass
from pydantic import ValidationError
from sqlalchemy.orm import Session
from degreebuddy.core.fixes import attach_pairs, pairs_in_blocks
from degreebuddy.core.rules import ProgramRequirements, Requisites
from degreebuddy.db.models import CatalogEdition, Course, ParseCache, Program, ProgramRule, RequisiteRule, School
from degreebuddy.ingest.hashing import stable_hash
from degreebuddy.ingest.parsers import ParseResult, RuleParser

SCHEMA_VERSION = "rules-v3.1"


@dataclass
class RuleStats:
    parsed: int = 0
    cached: int = 0
    failed: int = 0
    skipped_current: int = 0


def requisite_input(c: Course) -> dict:
    return {"code": c.code, "title": c.title, "requisites_text": c.requisites_text}


def program_input(p: Program, attribute_hints: dict) -> dict:
    return {"id": p.slug, "name": p.name, "kind": p.kind, "blocks": p.blocks, "attribute_hints": attribute_hints}


def _cached_or_parse(session: Session, kind: str, ihash: str, parser: RuleParser, call) -> tuple[ParseResult, bool]:
    row = session.query(ParseCache).filter_by(kind=kind, input_hash=ihash, parser=parser.id).one_or_none()
    if row:
        return ParseResult(payload=row.output, parser=parser.id), True
    res = call()
    if res.payload is not None:
        session.add(ParseCache(kind=kind, input_hash=ihash, parser=parser.id, output=res.payload))
        session.flush()
    return res, False


def _validated(session: Session, kind: str, ihash: str, parser: RuleParser, res: ParseResult, model_cls, key, failures: dict):
    """Re-validate whatever a parser/cache returned; a bad payload is a recorded failure, never a crash,
    and a bad cache entry (e.g. from an older schema) is evicted so it is not served again."""
    try:
        return model_cls.model_validate(res.payload)
    except ValidationError as e:
        session.query(ParseCache).filter_by(kind=kind, input_hash=ihash, parser=parser.id).delete()
        failures[key] = "invalid payload: " + str(e).splitlines()[0][:200]
        return None


def parse_rules(session: Session, edition: CatalogEdition, parser: RuleParser, limit: int | None = None,
                failures: dict | None = None, courses: bool = True, programs: bool = True) -> RuleStats:
    st = RuleStats()
    failures = failures if failures is not None else {}
    school: School = session.get(School, edition.school_id)
    hints = school.config.get("attribute_namespaces", {})
    q = session.query(Course).filter(Course.edition_id == edition.id, Course.requisites_text != "")
    for n, c in enumerate(q.order_by(Course.code) if courses else []):
        if limit is not None and n >= limit:
            break
        inp = requisite_input(c)
        ih = stable_hash([SCHEMA_VERSION, inp])
        cur = c.requisite_rule
        if cur and cur.input_hash == ih and cur.status in ("auto", "needs_review", "approved"):
            st.skipped_current += 1; continue
        res, was_cached = _cached_or_parse(session, "requisite", ih, parser, lambda: parser.parse_requisites(inp))
        if res.payload is None:
            failures[("course", c.code)] = res.error; st.failed += 1; continue
        req = _validated(session, "requisite", ih, parser, res, Requisites, ("course", c.code), failures)
        if req is None:
            st.failed += 1; continue
        status = "auto" if req.confidence == "high" and not req.ambiguities and not req.unparsed else "needs_review"
        if cur is None:
            session.add(RequisiteRule(course_id=c.id, rules=req.model_dump(mode="json"), confidence=req.confidence, status=status, parser=res.parser, input_hash=ih))
        else:
            if cur.status == "approved" and cur.input_hash != ih:
                status = "needs_review"  # source text changed under a human-approved rule: re-review
            cur.rules, cur.confidence, cur.status, cur.parser, cur.input_hash, cur.reviewed_by = req.model_dump(mode="json"), req.confidence, status, res.parser, ih, None
        st.cached += was_cached; st.parsed += not was_cached
    for p in (session.query(Program).filter_by(edition_id=edition.id).order_by(Program.slug) if programs else []):
        if not p.blocks:
            continue
        inp = program_input(p, hints)
        ih = stable_hash([SCHEMA_VERSION, inp])
        cur = p.rule
        if cur and cur.input_hash == ih and cur.status in ("auto", "needs_review", "approved"):
            st.skipped_current += 1; continue
        res, was_cached = _cached_or_parse(session, "program", ih, parser, lambda: parser.parse_program(inp))
        if res.payload is None:
            failures[("program", p.slug)] = res.error; st.failed += 1; continue
        pr = _validated(session, "program", ih, parser, res, ProgramRequirements, ("program", p.slug), failures)
        if pr is None:
            st.failed += 1; continue
        pr = ProgramRequirements.model_validate(attach_pairs(pr.model_dump(mode="json"), pairs_in_blocks(p.blocks)))     # whatever the parser made of "CHEM 102 & 102L"
        status = "auto" if pr.confidence == "high" and not pr.ambiguities and not pr.unparsed else "needs_review"
        if cur is None:
            session.add(ProgramRule(program_id=p.id, rules=pr.model_dump(mode="json"), confidence=pr.confidence, status=status, parser=res.parser, input_hash=ih))
        else:
            cur.rules, cur.confidence, cur.status, cur.parser, cur.input_hash, cur.reviewed_by = pr.model_dump(mode="json"), pr.confidence, status, res.parser, ih, None
        st.cached += was_cached; st.parsed += not was_cached
    session.commit()
    return st
