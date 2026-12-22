"""The saved-plan format has a version. Old plans are upgraded when they are read, never discarded.

To change the format: bump CURRENT_VERSION, add `_STEPS[old] = fn` that turns a version-`old` dict into version `old + 1`, and add a test.
The frontend sends and expects `v`; a plan saved before versions existed has no `v` and counts as version 1."""
from __future__ import annotations

CURRENT_VERSION = 2


def _v1_to_v2(d: dict) -> dict:
    """Version 1 had no marker and left optional keys out; version 2 always carries them."""
    d.setdefault("programs", [])
    d.setdefault("showSummers", False)
    d.setdefault("courses", [])
    return d


_STEPS = {1: _v1_to_v2}


def migrate_plan_data(data):
    """Return `data` upgraded to CURRENT_VERSION (a new dict; the input is not changed). Anything that is not a dict, or comes from a newer
    version than this server knows, is returned as it is: better to show it than to lose it."""
    if not isinstance(data, dict):
        return data
    out = dict(data)
    v = out.get("v", 1)
    if not isinstance(v, int) or v > CURRENT_VERSION:
        return out
    while v < CURRENT_VERSION:
        out = _STEPS[v](out)
        v += 1
    out["v"] = CURRENT_VERSION
    return out
