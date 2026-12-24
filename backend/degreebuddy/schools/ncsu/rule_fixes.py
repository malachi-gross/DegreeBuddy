"""Corrections to NC State's machine-read rules (core/fixes.py explains them). `pairs.json` holds the courses that share a table cell on the
catalog's program pages ("CH 101 & CH 102"), read from the pages on 23 December 2026. Two cells were left out because the page itself looks
wrong and a person has to read it: ECI 204 & ED 204 (3 credits for both) and BCH 455 & BCH 555 (one course at two levels).

`rereads.json` holds the programs whose required courses the first read missed: they were printed as a semester grid or on a tab with another
name. tools/reread_ncsu.py writes it (plan_grid.py reads the grids, hand_read.py holds the pages a person has to read)."""
import json
from pathlib import Path

_HERE = Path(__file__).parent
RULE_FIXES = {"2026-27": {"pairs": json.loads((_HERE / "pairs.json").read_text()), "rereads": json.loads((_HERE / "rereads.json").read_text())}}
