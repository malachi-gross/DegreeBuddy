"""Offline (no API key) rule parsing: export work as batch files, let any LLM agent write results files,
then validate and load them through the normal rules stage (same schema checks, caching and review statuses).

Requisite text is parsed once per DISTINCT text; every course with that text gets the result.
Results files are JSON objects {"<id>": <Requisites payload>}; invalid ones are reported, never loaded.
"""
from __future__ import annotations
import json
from pathlib import Path
from pydantic import ValidationError
from sqlalchemy.orm import Session
from degreebuddy.core.rules import ProgramRequirements, Requisites
from degreebuddy.db.models import CatalogEdition, Course, Program, School
from degreebuddy.ingest import rules_stage
from degreebuddy.ingest.hashing import stable_hash
from degreebuddy.ingest.parsers import ParseResult


def text_id(text: str) -> str:
    return stable_hash(text)[:12]


def export_requisites(session: Session, edition: CatalogEdition, out: Path, batch_size: int = 50) -> int:
    """Write distinct requisite texts (not yet parsed with the current schema) as batch_NNN.json files."""
    out.mkdir(parents=True, exist_ok=True)
    seen: dict[str, dict] = {}
    for c in session.query(Course).filter(Course.edition_id == edition.id, Course.requisites_text != "").order_by(Course.code):
        t = c.requisites_text.strip()
        if not t:
            continue
        cur = c.requisite_rule
        if cur and cur.input_hash == stable_hash([rules_stage.SCHEMA_VERSION, rules_stage.requisite_input(c)]):
            continue
        it = seen.setdefault(text_id(c.requisites_text), {"id": text_id(c.requisites_text), "text": c.requisites_text, "example_course": c.code})
    items = list(seen.values())
    for i in range(0, len(items), batch_size):
        (out / f"batch_{i // batch_size:03d}.json").write_text(json.dumps(items[i:i + batch_size], indent=1))
    return len(items)


def validate_results(path: Path, model_cls=Requisites) -> tuple[dict[str, dict], dict[str, str]]:
    """Return (valid payloads by id, error message by id) for one results file."""
    good, bad = {}, {}
    try:
        data = json.loads(path.read_text())
    except Exception as e:  # noqa: BLE001
        return {}, {"*": f"unreadable: {e}"}
    for k, v in data.items():
        try:
            good[k] = model_cls.model_validate(v).model_dump(mode="json")
        except ValidationError as e:
            bad[k] = str(e).splitlines()[0][:200] + " | " + (str(e).splitlines()[1][:120] if len(str(e).splitlines()) > 1 else "")
    return good, bad


class TextKeyedParser:
    """Serves requisite results looked up by the course's requisite text (offline parses)."""
    def __init__(self, parser_id: str, by_id: dict[str, dict], programs: dict[str, dict] | None = None):
        self.id, self.by_id, self.programs = parser_id, by_id, programs or {}

    def parse_requisites(self, item: dict) -> ParseResult:
        p = self.by_id.get(text_id(item["requisites_text"]))
        return ParseResult(payload=p, error=None if p else "no offline result", parser=self.id)

    def parse_program(self, doc: dict) -> ParseResult:
        p = self.programs.get(doc["id"])          # program results are keyed by program slug
        return ParseResult(payload=p, error=None if p else "not offline-parsed", parser=self.id)


def load_requisites(session: Session, edition: CatalogEdition, results_dir: Path, parser_id: str) -> dict:
    by_id, bad = {}, {}
    for f in sorted(results_dir.glob("result_*.json")):
        g, b = validate_results(f)
        by_id.update(g); bad.update(b)
    failures: dict = {}
    st = rules_stage.parse_rules(session, edition, TextKeyedParser(parser_id, by_id), failures=failures, programs=False)
    return {"valid_results": len(by_id), "invalid_results": bad, "stats": st, "missing": sum(1 for k in failures if k[0] == "course")}


def load_programs(session: Session, edition: CatalogEdition, results_dir: Path, parser_id: str) -> dict:
    """Load `<slug>.json` program parses (validated as ProgramRequirements) through the normal rules stage."""
    good, bad = {}, {}
    for f in sorted(results_dir.glob("*.json")):
        g, b = _validate_program(f)
        good.update(g); bad.update(b)
    failures: dict = {}
    st = rules_stage.parse_rules(session, edition, TextKeyedParser(parser_id, {}, good), failures=failures, courses=False)
    return {"valid_results": len(good), "invalid_results": bad, "stats": st,
            "no_result": sorted(k[1] for k in failures if k[0] == "program" and k[1] not in good)}


def _validate_program(path: Path) -> tuple[dict[str, dict], dict[str, str]]:
    slug = path.stem
    try:
        return {slug: ProgramRequirements.model_validate(json.loads(path.read_text())).model_dump(mode="json")}, {}
    except (ValidationError, ValueError) as e:
        return {}, {slug: str(e).splitlines()[0][:200]}
