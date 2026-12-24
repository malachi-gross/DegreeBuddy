"""List the courses that share one table cell on a school's program pages ("CHEM 102 & 102L"), for its rule_fixes.

    python -m degreebuddy.tools.find_pairs --school <slug> --pages <folder of stored pages>      # writes JSON to standard output

A stored page is a JSON file with `url` and `text` (the page's HTML). No network, no database, no language model."""
from __future__ import annotations
import argparse
import json
import sys
from pathlib import Path
from degreebuddy.core.fixes import pairs_in_blocks
from degreebuddy.schools import get_school


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--school", required=True)
    ap.add_argument("--pages", required=True, type=Path)
    a = ap.parse_args(argv)
    adapter = get_school(a.school).make_adapter("")
    out: dict[str, dict] = {}
    for f in sorted(a.pages.glob("*.json")):
        page = json.loads(f.read_text())
        html = page.get("text") or ""
        if "sc_courselist" not in html:
            continue
        p = adapter.parse_program(page["url"], html)
        if p is not None and (pairs := pairs_in_blocks(p.blocks)):
            out[p.slug] = dict(sorted(pairs.items()))
    json.dump(dict(sorted(out.items())), sys.stdout, indent=0, separators=(",", ":"))
    print(f"{len(out)} programs, {sum(map(len, out.values()))} pairs", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
