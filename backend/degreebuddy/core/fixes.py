"""Corrections to machine-read program rules, as plain data. Three kinds:

- rereads: a page was read again after the reader missed part of it (NC State's semester grids). The new rules replace exactly the stored rules
  they were made from (`for` is their fingerprint), so once a later parse stores something new these stop applying.

- pairs: a catalog table cell can hold several required courses ("CHEM 102 & 102L"). Where a rule names only the first one, the rest are
  added back. Pairs come from the page itself (`pairs_in_blocks`), so nothing is guessed.
- amendments: something the page states that the parser left as a note ("only one Focus Capacity per course", "in the first academic year").

All are safe to apply twice, and both leave a rule alone when it already says the right thing. A school's pack lists its corrections per catalog
year (schools/<school>/rule_fixes.py); they ship with the code, like renamed subjects, so stored rules and their review status stay as they are."""
from __future__ import annotations
import copy
from degreebuddy.core.rules import ProgramRequirements
from degreebuddy.ingest.hashing import stable_hash


def pairs_in_blocks(blocks: list[dict]) -> dict[str, list[str]]:
    """{first course: [courses required with it]} for a program page. A course that the page also lists on its own is left out: the page
    then means different things in different places and a person has to read it."""
    pairs: dict[str, list[str]] = {}
    alone: set[str] = set()
    for b in blocks:
        for row in b.get("rows") or []:
            if not row.get("codes"):
                continue
            more = [c[0] for c in row.get("with_codes") or [] if c]
            for code in row["codes"]:
                if not more:
                    alone.add(code)
                elif pairs.setdefault(code, more) != more:
                    alone.add(code)
    return {c: m for c, m in pairs.items() if c not in alone}


def _walk(n):
    yield n
    for c in n.get("children") or []:
        yield from _walk(c)


def _codes_in(n) -> set[str]:
    return {x["code"] for x in _walk(n) if x["type"] == "course"}


def attach_pairs(rules: dict, pairs: dict[str, list[str]]) -> dict:
    """The rules with every pair whole. A course becomes "all of" the pair; in a list to choose from, the pair becomes one pick."""
    if not pairs:
        return rules
    rules = copy.deepcopy(rules)

    def fix(n, beside: set[str]):
        if n["type"] == "course":
            more = [c for c in pairs.get(n["code"], []) if c not in beside]
            if more:
                return {"type": "all_of", "label": n.get("label"), "children": [{**n, "label": None}, *({"type": "course", "code": c, "min_grade": n.get("min_grade")} for c in more)]}
        elif n["type"] == "select":
            listed = {c for f in n["pool"]["include"] for c in f.get("codes") or []}
            for f in n["pool"]["include"]:
                whole = [c for c in f.get("codes") or [] if c in pairs and not listed & set(pairs[c])]
                if whole and not f.get("subjects") and not f.get("attributes"):
                    f["codes"] = [c for c in f["codes"] if c not in whole]
                    f["bundles"] = [*(f.get("bundles") or []), *([c, *pairs[c]] for c in whole)]
        elif n.get("children"):
            # inside "all of", a partner that is already listed next to the course is not added again; in a choice each option stands alone
            near = beside | _codes_in(n) if n["type"] == "all_of" else beside
            n["children"] = [fix(c, near) for c in n["children"]]
        return n
    for s in rules["sections"]:
        s["root"] = fix(s["root"], set())
    return rules


def amend(rules: dict, changes: list[dict]) -> dict:
    """Apply a pack's amendments. Each names a section and then one of:
    {"set": {...}} on the section, {"child": label or code, "set": {...}} on a requirement in it, or {"distinct_except": [labels]}: every
    requirement of the section except those needs a course of its own. {"limit": {...}} needs no section: it adds a constraint to the program. An amendment whose target is not there does nothing."""
    if not changes:
        return rules
    rules = copy.deepcopy(rules)
    by_name = {s["name"]: s for s in rules["sections"]}
    for ch in changes:
        if "limit" in ch:                                  # a rule over the whole degree that the parser left as a note
            if not any(c["text"] == ch["limit"]["text"] for c in rules.setdefault("constraints", [])):
                rules["constraints"].append(copy.deepcopy(ch["limit"]))
            continue
        s = by_name.get(ch["section"])
        if s is None:
            continue
        if "distinct_except" in ch:
            root = s["root"]
            if root["type"] != "all_of" or root.get("distinct") or any(c.get("distinct") for c in root["children"]):
                continue
            rest = [c for c in root["children"] if c.get("label") in ch["distinct_except"]]
            own = [c for c in root["children"] if c not in rest]
            if own:
                group = {"type": "all_of", "distinct": True, "children": own}
                s["root"] = {**root, "children": [group, *rest]} if rest else {**root, "distinct": True}
        elif "child" in ch:
            for n in _walk(s["root"]):
                if ch["child"] in (n.get("label"), n.get("code")):
                    n.update(ch["set"])
        else:
            s.update(ch["set"])
    return rules


def apply_fixes(slug: str, rules: dict, fixes: dict) -> dict:
    """`fixes` is one catalog year of a pack's RULE_FIXES: {"rereads": {slug: {"for": ..., "rules": {...}}}, "pairs": {slug: {...}}, "amend": {slug: [...]}}."""
    again = (fixes.get("rereads") or {}).get(slug)
    if again and again["for"] == stable_hash(rules):
        rules = ProgramRequirements.model_validate(again["rules"]).model_dump(mode="json")
    return amend(attach_pairs(rules, (fixes.get("pairs") or {}).get(slug) or {}), (fixes.get("amend") or {}).get(slug) or [])
