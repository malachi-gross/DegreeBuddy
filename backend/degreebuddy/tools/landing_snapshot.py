"""Check every school's sample plan against the catalog, then write the landing page's data file.

    python -m degreebuddy.tools.landing_snapshot [--api https://api.degreebuddy.com] [--out ../frontend/lib/landing.json] [--check]

The landing page draws itself from that file with no API call, so it appears at once. Run this after changing a sample plan, a theme or a school's
programs. It reads the public API only (no database, no keys). If any plan has a problem it prints every one and writes nothing.
--check reports problems without writing."""
from __future__ import annotations
import argparse
import json
import math
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from degreebuddy.schools import all_schools

TERM_ORDINALS = (0, 1, 3, 4, 6, 7, 9, 10)          # fall and spring of four years; 2, 5 and 8 are the summers
OUT = Path(__file__).resolve().parents[3] / "frontend" / "lib" / "landing.json"
WORD = re.compile(r"[a-z0-9]+")


def short_title_ok(short: str, full: str) -> bool:
    """A short title may drop words or cut "Introduction" to "Intro"; it may not use a word the catalog title lacks."""
    have = WORD.findall(full.lower())
    return all(any(h == w or (len(w) >= 3 and h.startswith(w)) for h in have) for w in WORD.findall(short.lower()))


def plan_shape_problems(plan, info) -> list[str]:
    """What can be checked without a catalog: eight terms, no repeats, and one requirement per course."""
    out = []
    codes = [c for term in plan for c, _t, _k in term if c]
    if len(plan) != 8:
        out.append(f"{len(plan)} terms, expected 8")
    out += [f"{c} is planned twice" for c in sorted({c for c in codes if codes.count(c) > 1})]
    used = [c for cs in info["covers"].values() for c in cs]
    out += [f"{c} covers two requirements" for c in sorted({c for c in used if used.count(c) > 1})]
    out += [f"{c} covers a requirement but is not in the plan" for c in used if c not in codes]
    out += [f"{c} ({k}) is in the plan but covers nothing" for term in plan for c, _t, k in term if c and k == 0 and c not in used]
    return out


def runs_in(offering: dict | None, season: str) -> bool:
    """Mostly offered in this season, going by history. No history means nothing to say against it."""
    if not offering or not offering.get("text"):
        return offering is None or offering.get("label") is None
    m = re.search(rf"(\d+) of the last (\d+) {season}s", offering["text"])
    return bool(m) and int(m[1]) / int(m[2]) >= 0.6


def course_codes(node: dict | None) -> set[str]:
    """Every course a requisite rule names."""
    if not node:
        return set()
    own = {node["code"], *node.get("aliases", []), *node.get("formerly", [])} if node.get("type") == "course" else set()
    return own.union(*(course_codes(c) for c in node.get("children") or []))


def prerequisite_routes(terms: list[list[str]], named: dict[str, set[str]]) -> list[list[str]]:
    """[earlier course, later course] for every planned prerequisite, leaving out a direct route when the same trip exists through a course between."""
    term = {c: i for i, cs in enumerate(terms) for c in cs}
    before = {c: {p for p in named.get(c, ()) if p in term and term[p] < term[c]} for c in term}
    def reach(c: str) -> set[str]:
        return set().union(*({p} | reach(p) for p in before[c]))
    return [[p, c] for c in term for p in sorted(before[c], key=lambda x: (term[x], x)) if not any(p in reach(q) for q in before[c] if q != p)]


def route_lanes(terms: list[list[str]], routes: list[list[str]]) -> dict[str, int]:
    """A lane for every course so that the routes run short and seldom cross. A seeded search: the same plan always gives the same map."""
    lanes = max(map(len, terms))
    term = {c: i for i, cs in enumerate(terms) for c in cs}
    grid = [cs + [None] * (lanes - len(cs)) for cs in terms]
    on = {c for r in routes for c in r}

    def cost() -> float:
        at = {c: j for col in grid for j, c in enumerate(col) if c}
        total = sum(abs(at[a] - at[b]) ** 1.5 / (term[b] - term[a]) for a, b in routes)
        total += sum(.15 * abs(at[c] - (lanes - 1) / 2) for c in on)               # courses on a route sit near the middle
        for i, (a, b) in enumerate(routes):
            for c, d in routes[:i]:
                if term[a] < term[d] and term[c] < term[b] and a != c and b != d:
                    total += 1.2 * ((at[a] - at[c]) * (at[b] - at[d]) < 0)
        return total

    rng, best, now = random.Random(7), None, cost()
    low = now
    for step in range(12000):
        heat = 2.5 * (1 - step / 12000) ** 2 + .01
        col = rng.choice(grid)
        i, j = rng.sample(range(lanes), 2) if lanes > 1 else (0, 0)
        col[i], col[j] = col[j], col[i]
        new = cost()
        if new <= now or rng.random() < math.exp((now - new) / heat):
            now = new
            if best is None or now < low:
                low, best = now, [list(c) for c in grid]
        else:
            col[i], col[j] = col[j], col[i]
    return {c: j for col in best or grid for j, c in enumerate(col) if c}


class Api:
    def __init__(self, base: str):
        self.base = base.rstrip("/")

    def __call__(self, path: str, body: dict | None = None):
        req = urllib.request.Request(self.base + path, data=json.dumps(body).encode() if body is not None else None, headers={"Content-Type": "application/json", "User-Agent": "degreebuddy-landing-snapshot"})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    return json.load(r)
            except urllib.error.HTTPError:
                raise                                  # an answer, not a dropped connection
            except (urllib.error.URLError, ConnectionError, TimeoutError):
                if attempt == 3:
                    raise
                time.sleep(1 + attempt)

    def course(self, edition: int, code: str) -> dict | None:
        try:
            return self(f"/editions/{edition}/courses/{urllib.parse.quote(code)}")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise


def build_school(api: Api, cfg, live: dict) -> tuple[dict, list[str]]:
    """(the school's entry in landing.json, every problem found)"""
    info, plan, ed = cfg.sample_info, cfg.sample_plan, live["published_edition"]["id"]
    bad = plan_shape_problems(plan, info)
    cal = live["calendar"]
    unit_credits = cal.get("default_course_credits") or 3
    codes = [c for term in plan for c, _t, _k in term if c]
    with ThreadPoolExecutor(3) as ex:
        found = dict(zip(codes, ex.map(lambda c: api.course(ed, c), codes)))
    extra = info.get("program_page_courses", {})
    enrollments, terms, free, total = [], [], 0.0, 0.0
    lo, hi = cfg.engine["term_credit_limits"]
    for i, term in enumerate(plan):
        rows, credits = [], 0.0
        for code, title, kind in term:
            if not code:
                n = unit_credits
                free += n
            else:
                c = found[code]
                if c is None and code not in extra:
                    bad.append(f"{code} is not in the catalog")
                    continue
                full, n = (c["title"], c["credits"][0]) if c else extra[code]
                if info["renamed"].get(code, None if short_title_ok(title, full) else "") not in (None, full):
                    bad.append(f'{code}: "{title}" does not match the catalog title "{full}"')
                if c and code not in info["season_ok"] and not runs_in(c.get("offering"), ("fall", "spring")[i % 2]):
                    bad.append(f"{code} is in a {('fall', 'spring')[i % 2]}: {c['offering']['text']}")
                enrollments.append({"code": code, "term": TERM_ORDINALS[i], "status": "planned", "credits": n})
            credits += n
            rows.append([code, title, kind, n])
        if not lo <= credits <= hi:
            bad.append(f"term {i + 1} has {credits:g}, outside {lo} to {hi}")
        total += credits
        terms.append(rows)
    programs = [p for p in (info["program"], info["gen_ed"]) if p]
    placed = [{"code": c, "term": -1, "status": "completed", "credits": 0, "source": "by_exam"} for c in info["placed_out"]]
    student = {"enrollments": placed + enrollments, "profile": {"cohort": "2027-fall", "programs": programs}, "unassigned_credits": free}
    audits = api(f"/editions/{ed}/audit", {"student": student, "programs": programs})
    need = max([cal["degree_credits"] or 0] + [a["credits_required"] or 0 for a in audits["audits"]])
    if total < need:
        bad.append(f"{total:g} {cal['unit_label']} planned, the degree needs {need:g}")
    for a in audits["audits"]:
        if a["percent"] < 100:
            bad.append(f"{a['slug']} audits at {a['percent']}%")
        bad += [f"{a['slug']}: {s['name']} is {s['status']}" for s in a["sections"] if s["status"] in ("partial", "unsatisfied") and s["name"] not in info.get("engine_exceptions", ())]
    bad += [f"{x['code']} earns no credit: {x['why']}" for x in audits.get("no_credit") or []]
    issues = api(f"/editions/{ed}/plan/validate", {"student": student})["issues"]
    bad += [i["message"] for i in issues if i["severity"] == "error"]
    full, instead = info["backup"]
    swaps = {x["code"]: x["title"] for x in api(f"/editions/{ed}/plan/swaps", {"student": student, "programs": programs, "code": full})["swaps"]}
    bad += [f"{c} is not a swap the engine offers for {full} (it offers {', '.join(list(swaps)[:12])})" for c in instead if c not in swaps]
    majors = sum(1 for p in api(f"/editions/{ed}/programs") if p["kind"] == "major" and p["has_rules"])
    by_term = [[c for c, _t, _k in term if c] for term in plan]
    routes = prerequisite_routes(by_term, {c: course_codes(((d or {}).get("requisites") or {}).get("rules", {}).get("root")) for c, d in found.items()})
    entry = {"slug": cfg.slug, "name": cfg.name, "theme": cfg.theme, "majors": majors, "unit": cal["unit_label"], "total": total, "program": info["program_name"],
             "gen_ed": bool(info["gen_ed"]), "assumes": info["assumes"], "terms": terms,
             "covers": [[name, list(cs)] for name, cs in info["covers"].items()], "backup": {"full": full, "instead": [[c, swaps.get(c, "")] for c in instead]}, "routes": routes, "lanes": route_lanes(by_term, routes)}
    return entry, bad


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--api", default="https://api.degreebuddy.com")
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--check", action="store_true", help="report problems, write nothing")
    args = ap.parse_args()
    api = Api(args.api)
    live = {s["slug"]: s for s in api("/schools") if s["published_edition"]}
    cfgs = sorted((c for c in all_schools() if c.slug in live and c.sample_info), key=lambda c: c.name)
    with ThreadPoolExecutor(3) as ex:
        results = list(ex.map(lambda c: build_school(api, c, live[c.slug]), cfgs))
    failed = False
    for cfg, (entry, bad) in zip(cfgs, results):
        print(f"{cfg.slug}: {entry['total']:g} {entry['unit']}, {entry['majors']} majors, {'OK' if not bad else f'{len(bad)} problem(s)'}")
        for b in bad:
            print(f"  - {b}")
        failed |= bool(bad)
    if failed:
        print("nothing written")
        return 1
    if not args.check:
        rows = json.dumps([e for e, _ in results], ensure_ascii=False, indent=1)
        args.out.write_text(re.sub(r"\[\s+(\"[^\]\[]*?)\s+\]", lambda m: "[" + re.sub(r"\s*\n\s*", " ", m[1]) + "]", rows) + "\n")
        print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
