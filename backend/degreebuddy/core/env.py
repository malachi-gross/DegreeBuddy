"""Environment lookup. Settings are `DEGREEBUDDY_*`; the old `PATHFINDER_*` names still work as a fallback."""
import os


def env(name: str, default: str | None = None) -> str | None:
    """Value of `name` (a DEGREEBUDDY_* variable), falling back to its legacy PATHFINDER_* spelling."""
    val = os.environ.get(name)
    if val is None and name.startswith("DEGREEBUDDY_"):
        val = os.environ.get("PATHFINDER_" + name[len("DEGREEBUDDY_"):])
    return default if val is None else val
