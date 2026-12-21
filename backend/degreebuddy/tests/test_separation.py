"""Enforces the shared / school-specific boundary: shared packages must not know any school."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHARED = ["core", "platforms", "db", "ingest", "api"]
# tokens that only make sense for one school
FORBIDDEN_TOKENS = re.compile(r"IDEAs|FC-[A-Z]+|FY-SEMINAR|ConnectCarolina|Kenan|Carolina", re.I)


def shared_files():
    for pkg in SHARED:
        yield from (ROOT / pkg).rglob("*.py")


def test_shared_code_never_imports_a_school_except_via_registry():
    allowed_registry = re.compile(r"from degreebuddy\.schools import (get_school|all_schools)")
    for f in shared_files():
        for n, line in enumerate(f.read_text().splitlines(), 1):
            if re.search(r"degreebuddy\.schools|from degreebuddy import schools", line) and not allowed_registry.search(line):
                if "degreebuddy.schools.base" in line:
                    continue  # the config dataclass is shared vocabulary
                raise AssertionError(f"{f.relative_to(ROOT)}:{n} imports a school directly: {line.strip()}")


def test_shared_code_contains_no_school_vocabulary_outside_comments():
    for f in shared_files():
        text = f.read_text()
        # strip docstrings and comments: documentation may use a school as the worked example
        text = re.sub(r'"""[\s\S]*?"""', "", text)
        text = re.sub(r"#.*", "", text)
        m = FORBIDDEN_TOKENS.search(text)
        assert not m, f"{f.relative_to(ROOT)} contains school-specific token {m.group(0)!r}"
