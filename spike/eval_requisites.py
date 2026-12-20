"""Automatic checks on LLM requisite parses + a hand-check sheet. Measures consistency, not truth."""
import json, re, random, collections
from pathlib import Path
from core.rules import Requisites, course_codes, walk as rwalk, ConditionNode

D = Path(__file__).parent / "data/unc/eval"


def text_codes(text: str) -> set[str]:
    """Every code mentioned in text, expanding bare numbers with the last subject seen."""
    text = re.sub(r"\b([A-Z]{2,5})/\s*([A-Z]{2,5})\s+(\d{2,3}[A-Z]{0,2})\b", lambda m: f"{m.group(1)} {m.group(3)} {m.group(2)} {m.group(3)}", text)
    out, subj = set(), None
    for m in re.finditer(r"\b([A-Z]{3,5})\s+(\d{2,3}[A-Z]{0,2})\b|\b(\d{2,3}[A-Z]{0,2})\b", text):
        if m.group(1):
            subj = m.group(1); out.add(f"{subj} {m.group(2)}")
        elif subj and m.group(3):
            out.add(f"{subj} {m.group(3)}")
    return out



rows, res = [], collections.Counter()
for i in ["2"]:
    inp = json.load(open(D / f"req{i}_input.json"))
    try:
        out = json.load(open(D / f"req{i}_output.json"))
    except FileNotFoundError:
        print("missing batch", i); continue
    by = {o["code"]: o for o in out}
    for it in inp:
        res["items"] += 1
        o = by.get(it["code"])
        if not o: res["missing_output"] += 1; continue
        try:
            r = Requisites.model_validate(o["requisites"])
        except Exception as e:
            res["schema_invalid"] += 1; continue
        t = it["requisites_text"]
        mentioned, produced = text_codes(t), course_codes(r.root)
        halluc, omitted = sorted(produced - mentioned), sorted(mentioned - produced)
        nodes = list(rwalk(r.root))
        has_perm = any(isinstance(n, ConditionNode) and n.kind == "permission" for n in nodes)
        perm_in_text = bool(re.search(r"permission|consent", t, re.I))
        flags = []
        if halluc: flags.append("hallucinated:" + ",".join(halluc)); res["hallucinated"] += 1
        if omitted: flags.append("omitted:" + ",".join(omitted)); res["omitted"] += 1
        if perm_in_text and not has_perm: flags.append("permission-missed"); res["permission_missed"] += 1
        if r.confidence == "low": res["low_confidence"] += 1
        if not flags: res["clean_auto"] += 1
        rows.append({"code": it["code"], "stratum": it["stratum"], "text": t, "parsed": json.loads(r.model_dump_json()), "confidence": r.confidence, "flags": flags})

print(dict(res))
json.dump(rows, open(D / "results_v2.json", "w"), indent=1)
random.seed(3)
flagged = [r for r in rows if r["flags"] or r["confidence"] != "high"]
clean = [r for r in rows if not r["flags"] and r["confidence"] == "high"]
pick = random.sample(flagged, min(8, len(flagged))) + random.sample(clean, min(12, len(clean)))


def show(n, d=0):
    p = "  " * d
    if n["type"] in ("all_of", "any_of", "n_of"):
        return f"{p}{n['type'].upper()}{' n='+str(n['n']) if n['type']=='n_of' else ''}\n" + "\n".join(show(c, d + 1) for c in n["children"])
    if n["type"] == "course":
        return f"{p}{n['code']}" + (f" (min {n['min_grade']})" if n.get("min_grade") else "") + ("" if n["timing"] == "before" else f" [{n['timing']}]")
    if n["type"] == "select":
        return f"{p}SELECT min_courses={n.get('min_courses')} min_credits={n.get('min_credits')} pool={json.dumps({k: v for k, v in n['pool'].items() if v})}"
    return f"{p}<{n['kind']}: {n['text']}>"


with open(D / "spot_check_v2.md", "w") as f:
    f.write("# Requisite parse spot-check (mark each OK / WRONG)\n\n")
    for k, r in enumerate(pick, 1):
        f.write(f"## {k}. {r['code']}  ({r['stratum']}, conf={r['confidence']}, flags={r['flags']})\n\n**Catalog text:** {r['text']}\n\n**Parsed:**\n```\n{show(r['parsed']['root']) if r['parsed']['root'] else '(none)'}\n```\n\n")
print("wrote spot_check.md with", len(pick), "items")
