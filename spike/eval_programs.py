"""Checks on LLM program-requirement parses: schema validity, invented codes, dropped codes."""
import json, glob, re
from pathlib import Path
from core.rules import ProgramRequirements, walk, CourseNode, SelectNode, ConditionNode, NOfNode

D = Path(__file__).parent / "data/unc/eval"
tot = {"docs": 0, "valid": 0, "invented": 0, "dropped_docs": 0}
report = []
for inp in sorted(D.glob("prog_*_input.json")):
    did = json.load(open(inp))
    out = D / inp.name.replace("_input", "_output")
    tot["docs"] += 1
    if not out.exists():
        report.append((did["id"], "NO OUTPUT")); continue
    try:
        pr = ProgramRequirements.model_validate(json.load(open(out)))
    except Exception as e:
        report.append((did["id"], "INVALID " + str(e)[:120])); continue
    tot["valid"] += 1
    in_codes = {c for b in did["blocks"] if b["kind"] == "table" for r in b["rows"] for c in r.get("codes", [])}
    text = " ".join(json.dumps(b) for b in did["blocks"])
    text_codes = set(re.findall(r"[A-Z]{2,6} \d{2,4}[A-Z]{0,2}", text.replace("\\u00a0", " ")))
    out_codes, kinds = set(), {}
    for s in pr.sections:
        for n in walk(s.root):
            kinds[n.type] = kinds.get(n.type, 0) + 1
            if isinstance(n, CourseNode): out_codes.add(n.code)
            if isinstance(n, SelectNode):
                for fl in n.pool.include + n.pool.exclude:
                    out_codes.update(fl.codes)
                    for bd in fl.bundles: out_codes.update(bd)
            if isinstance(n, CourseNode): out_codes.update(n.aliases)
    invented = sorted(out_codes - in_codes - text_codes)
    dropped = sorted(in_codes - out_codes)
    tot["invented"] += len(invented); tot["dropped_docs"] += bool(dropped)
    report.append((did["id"], f"valid conf={pr.confidence} sections={len(pr.sections)} nodes={kinds} constraints={len(pr.constraints)} ambig={len(pr.ambiguities)} invented={invented} dropped={len(dropped)}/{len(in_codes)} {dropped[:8]}"))
for r in report: print(*r)
print(tot)
