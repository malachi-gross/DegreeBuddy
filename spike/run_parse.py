"""Usage: python run_parse.py unc -> data/<school>/parsed/*.jsonl + a quality report (no LLM involved)."""
import sys, json, collections, re
from pathlib import Path
from run_crawl import load_adapter, ROOT
from core.fetch import PoliteFetcher


def main():
    school = sys.argv[1]
    f = PoliteFetcher(ROOT / "data" / school / "raw", offline=True)
    a = load_adapter(school, f)
    out = ROOT / "data" / school / "parsed"
    out.mkdir(parents=True, exist_ok=True)
    courses, programs, empty_course_pages, empty_programs = {}, [], [], []
    for u in a.course_page_urls():
        cs = a.parse_courses(u, f.get(u)["text"])
        if not cs:
            empty_course_pages.append(u)
        for c in cs:
            courses[c.code] = c
    for u in a.program_page_urls():
        p = a.parse_program(u, f.get(u)["text"])
        if p is None or not p.rows:
            empty_programs.append(u)
        if p is not None:
            programs.append(p)
    (out / "courses.jsonl").write_text("\n".join(c.model_dump_json() for c in courses.values()))
    (out / "programs.jsonl").write_text("\n".join(p.model_dump_json() for p in programs))

    # ---- quality report ----
    codes = set(courses)
    with_req = [c for c in courses.values() if c.requisites_text]
    req_refs = [r.code for c in with_req for r in c.requisites_refs]
    dangling_req = sorted({r for r in req_refs if r not in codes})
    prog_codes = [c for p in programs for r in p.rows for c in r.codes]
    dangling_prog = sorted({c for c in prog_codes if c not in codes})
    rep = {
        "courses": len(courses),
        "course_pages_without_courses": empty_course_pages,
        "courses_with_requisites": len(with_req),
        "requisites_with_no_links": sum(1 for c in with_req if not c.requisites_refs),
        "requisite_refs_total": len(req_refs), "requisite_refs_dangling": len(dangling_req), "dangling_req_sample": dangling_req[:20],
        "programs": len(programs), "programs_without_rows": empty_programs,
        "programs_by_type": dict(collections.Counter(p.program_type for p in programs)),
        "programs_with_sample_plan": sum(1 for p in programs if p.sample_plan),
        "program_course_refs_total": len(prog_codes), "program_course_refs_dangling": len(dangling_prog), "dangling_prog_sample": dangling_prog[:20],
        "comment_rows_total": sum(1 for p in programs for r in p.rows if r.kind == "comment"),
        "credit_range_courses": sum(1 for c in courses.values() if c.credits_min != c.credits_max),
        "gen_ed_tagged_courses": sum(1 for c in courses.values() if c.attributes.get("unc.gen_ed")),
        "attribute_keys": dict(collections.Counter(k for c in courses.values() for k in c.attributes)),
    }
    (ROOT / "data" / school / "parse_report.json").write_text(json.dumps(rep, indent=1))
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main()
