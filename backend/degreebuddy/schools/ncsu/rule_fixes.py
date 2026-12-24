"""Corrections to NC State's machine-read rules (core/fixes.py explains them). `pairs.json` holds the courses that share a table cell on the
catalog's program pages ("CH 101 & CH 102"), read from the pages on 23 December 2026. Two cells were left out because the page itself looks
wrong and a person has to read it: ECI 204 & ED 204 (3 credits for both) and BCH 455 & BCH 555 (one course at two levels)."""
import json
from pathlib import Path

RULE_FIXES = {"2026-27": {"pairs": json.loads((Path(__file__).parent / "pairs.json").read_text())}}
