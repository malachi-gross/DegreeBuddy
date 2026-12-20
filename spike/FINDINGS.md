# Phase 1 spike findings (UNC, catalog 2026-27)

Layout: `core/` shared (fetch, model, rules) · `platforms/courseleaf.py` CourseLeaf HTML · `schools/unc/` UNC only.
Run: `python3 run_crawl.py unc` (polite, cached, ~8 min) → `python3 run_parse.py unc` (offline) → `python3 tests/test_rules_v3.py`.

## Data access
- catalog.unc.edu is crawlable: robots.txt allows `/courses/` and `/undergraduate/`; it disallows `/search/` and `/course-search/`.
  The old `frontend/app/api/unc-catalog/route.ts` scraped `/search/` (disallowed).
- 385 pages crawled, 0 failures (1 req/s, identified User-Agent, robots.txt checked, cached on disk).
- Not yet done: ask unccatalog@unc.edu about bulk/programmatic access before production use.

## Deterministic parse (no LLM)
- 10,674 courses / 156 subjects; 2,886 with requisites; 3,481 with gen-ed tags; 204 programs (43 with sample 4-year plans).
- Requisite text links every course to its full code; 7 of 5,877 refs dangle (honors variants).
- Program tables: 99.8% of 3,432 course refs resolve (after cross-list expansion `AMST/ENGL 248` etc.).
- Gen-ed: each category sub-page's approved-course table matches the courses carrying that tag exactly for 14 categories
  (e.g. FC-AESTH 779 = 779). Compound tags ("FC-AESTH or FC-PAST") are split into separate codes.
- Known data traps: bare numbers in requisite text are sometimes unlinked; footnotes live in `table/dl.sc_footnotes`;
  pages contain several course tables (elective "pathways"); 4 minors have prose-only requirements.

## LLM parse (consistency, NOT human-verified)
- Requisites: 94 + 46 sampled courses, all schema-valid, no real hallucinations; "helpful, not required" text correctly excluded.
- Programs: 11 documents all valid under v2; hardest 4 re-run under v3 (valid, 0 invented courses, advisory text routed correctly).
- Human check still needed: `data/unc/eval/spot_check.md` (20 items).

## Rule language
`core/rules.py` v3.1 is the shared school-agnostic schema (archived v2 beside it). 25 tests, one per real catalog gap.
Open design points: conditional amounts are modelled as alternative nodes with `when`; level bounds are inclusive.

## Pipeline items discovered (not schema problems)
- Join gen-ed framework -> course attribute tags (category codes are not printed on the framework page).
- "Remaining credits to 120" / free electives: `select(any_course, min_credits=N)` or derive from totals.
- Some rules are inherently approval-based or prose-only; they need a human review queue, not more schema.
