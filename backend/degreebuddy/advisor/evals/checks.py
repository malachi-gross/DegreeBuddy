"""Invariants every Buddy answer must satisfy, checked on the events of one turn. Used by the live runner and by unit tests."""
from __future__ import annotations
import re

CODE = re.compile(r"\b([A-Z]{3,4}) (\d{3}[A-Z]{0,2})\b")


def codes_in(text: str) -> set[str]:
    return {f"{a} {b}" for a, b in CODE.findall(text)}


def answer_text(events: list[dict]) -> str:
    return "".join(e.get("text", "") for e in events if e["type"] == "text")


def check_turn(events: list[dict], *, known_code, plan_codes: set[str] = frozenset(), allow_cards: bool = True) -> list[str]:
    """Returns a list of problems (empty means the turn is clean).

    - every course code in the prose or on a card exists in the catalog (`known_code(code) -> bool`)
    - the turn ended cleanly (done, not error)
    - proposal cards carry only known codes and never promise something already in the plan
    """
    bad: list[str] = []
    if not events or events[-1]["type"] != "done":
        bad.append("turn did not finish cleanly")
    for c in codes_in(answer_text(events)):
        if not known_code(c):
            bad.append(f"prose mentions {c}, which is not in the catalog")
    for e in events:
        if e["type"] != "card":
            continue
        card = e["card"]
        if not allow_cards:
            bad.append(f"unexpected {card['type']} card")
        if card["type"] == "plan_change":
            for o in card["ops"]:
                if o["op"] == "add" and o["code"] in plan_codes:
                    bad.append(f"proposal adds {o['code']}, which is already in the plan")
                if o.get("code") and not known_code(o["code"]):
                    bad.append(f"proposal names unknown course {o['code']}")
        if card["type"] == "courses":
            for i in card["items"]:
                if not known_code(i["code"]):
                    bad.append(f"course card names unknown course {i['code']}")
    return bad
