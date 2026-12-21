"""Rule parsers: text -> validated rule JSON. An interface plus an Anthropic implementation.

Shared pipeline code depends only on `RuleParser`. Parsers must return JSON that validates against
core.rules; validation failures are fed back to the model for a bounded number of retries.
"""
from __future__ import annotations
import json
import os
from degreebuddy.core.env import env
from dataclasses import dataclass
from typing import Protocol
from pydantic import ValidationError
from degreebuddy.core.rules import ProgramRequirements, Requisites
from degreebuddy.ingest import prompts

DEFAULT_MODEL = env("DEGREEBUDDY_LLM_MODEL", "claude-sonnet-5-5")


@dataclass
class ParseResult:
    payload: dict | None      # validated rule JSON, or None on failure
    error: str | None = None
    parser: str = ""


class RuleParser(Protocol):
    id: str
    def parse_requisites(self, item: dict) -> ParseResult: ...
    def parse_program(self, doc: dict) -> ParseResult: ...


def extract_json(text: str) -> dict:
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        raise ValueError("no JSON object in model output")
    return json.loads(text[start:end + 1])


class AnthropicRuleParser:
    """Calls the Claude API. `client` is injectable so tests never touch the network."""

    def __init__(self, client=None, model: str = DEFAULT_MODEL, max_retries: int = 2):
        if client is None:
            import anthropic  # lazy: the package is only needed for real runs
            client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY
        self.client, self.model, self.max_retries = client, model, max_retries
        self.id = f"anthropic:{model}:prompts-v1"

    def _ask(self, system: str, user: str, model_cls) -> ParseResult:
        messages = [{"role": "user", "content": user}]
        last_err = ""
        for _ in range(self.max_retries + 1):
            resp = self.client.messages.create(model=self.model, max_tokens=12000, system=system, messages=messages)
            text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
            try:
                payload = extract_json(text)
                model_cls.model_validate(payload)
                return ParseResult(payload=payload, parser=self.id)
            except (ValueError, ValidationError) as e:
                last_err = str(e)[:1500]
                messages += [{"role": "assistant", "content": text},
                             {"role": "user", "content": f"That output failed validation:\n{last_err}\nReturn the corrected JSON object only."}]
        return ParseResult(payload=None, error=last_err, parser=self.id)

    def parse_requisites(self, item: dict) -> ParseResult:
        user = json.dumps({"course": item["code"], "title": item.get("title", ""), "requisites_text": item["requisites_text"],
                           "linked_course_codes": item.get("linked_course_codes", [])})
        return self._ask(prompts.requisite_system(), user, Requisites)

    def parse_program(self, doc: dict) -> ParseResult:
        return self._ask(prompts.program_system(), json.dumps(doc), ProgramRequirements)


class StaticParser:
    """Serves pre-made outputs (tests, offline replays of reviewed parses)."""
    id = "static"

    def __init__(self, requisites: dict[str, dict] | None = None, programs: dict[str, dict] | None = None):
        self.requisites, self.programs = requisites or {}, programs or {}

    def parse_requisites(self, item):
        p = self.requisites.get(item["code"])
        return ParseResult(payload=p, error=None if p else "no fixture", parser=self.id)

    def parse_program(self, doc):
        p = self.programs.get(doc["id"])
        return ParseResult(payload=p, error=None if p else "no fixture", parser=self.id)
