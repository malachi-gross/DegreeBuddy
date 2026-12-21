# Outstanding work (running list)

Add items as we find them; delete or move to "Done" when finished. Quick, related fixes are done in place and not listed.
Longer background lives in `STATUS.md`.

## UI
- [ ] Tag legend on the plan board (which color = which program / Gen Ed / Elective)
- [ ] Header polish: accent gradient, avatar chip for the signed-in user
- [ ] Dark mode (CSS tokens)
- [x] Catalog department filter (new `/editions/{id}/subjects`)
- [ ] Catalog filters still missing: credits, level, gen-ed attribute
- [ ] Replace remaining copy-pasted pill buttons (PlanBar, AutoPlan, CoursePicker, Detail, account/sign-in) with `Button`
- [ ] Add-to-plan from Program sample-plan rows and catalog cards
- [ ] Re-check every page at 390 / 768 / 1440 after each UI change (use real device emulation, not plain `--window-size`)

## Data / product
- [x] Program rules for the 160 programs with none: 156 parsed and loaded as drafts (201 of 205 programs now have rules). Remaining 4: coaching-education-minor and sexuality-studies-minor (catalog pages say paused, no requirements), doctor-of-dental-surgery-dds, pharmd (professional degrees)
- [x] `has_rules` in `/editions/{id}/programs` now means "rules row exists, not rejected, has sections" (done; takes effect on API restart)
- [ ] Human spot-check of parsed rules before publishing. Start with `spike/data/unc/parsed/programs_review.md` (sorted lowest confidence first; the 11 `auto` programs are unverified too) (`spike/data/unc/eval/spot_check.md`, scratchpad sample)
- [ ] ~107 dangling course references not checked; 7 docs parsed under rule language v2 need a v3.1 re-run; 5 programs have `kind` NULL
- [ ] Ask unccatalog@unc.edu about bulk access before production
- [ ] API `CatalogCache` is never invalidated; the API must be restarted after loading rules (add invalidation or a reload endpoint)

## Product features
- [ ] Share link, PDF/ICS export
- [ ] Production mailer for sign-in emails
- [ ] AI advisor chat (needs LLM key)
- [ ] UNC Summer I/II split
- [ ] Second school to prove the adapter abstraction

## Hygiene
- [ ] Run `npm run build` in `frontend-v2` (never run)
- [ ] Retire old `frontend/`, `backend/backend.py`, `backend/app/`; rotate keys in old `.env` files
- [ ] Program parse results (197 files) and `programs_review.md` are in `spike/data/unc/parsed/` but `spike/data/` is gitignored, so they exist only on this disk and in Postgres. Decide whether to track them (about 1.7 MB) or back them up
- [ ] Course requisite parse results (40 `result_*.json` files) still only in the old scratchpad
- [x] `.DS_Store` untracked and ignored

## Auto-planner coverage (sweep of all 200 audited programs, 2027-fall, 8 terms, empty plan)
Result: 196 of 200 plan (OK or with gaps). Fixed so far, each with a regression test: `sub` maximums, candidate crowding for `sub` slices, practicums named by code, requirements that cannot be scheduled (now skipped and reported in `PlanResult.skipped`, shown in the auto-plan preview), prerequisite closure depth (language sequences), program-stated credit totals above the school default.
Still failing:
- [ ] best-minor: engine rejects the plan, EDUC 532/615/689 not completed before EDUC 7xx (look at ordering/concurrency for graduate courses)
- [ ] spanish-professions-minor: track exclusivity constraint ("may not use the core courses of another track") is not modeled in the planner
- [ ] exercise-sport-science-major-ba-fitness-professional: needs EXSS 593 twice (repeatable, 3 cr, pool needs 6); planner takes each course once
- [ ] music-major-bmus: a pool of 3 codes cannot reach its 8-credit minimum (probably a parse error; check the page)
- [ ] Slow plans (10-15 s): aerospace-studies-minor, asian-studies-major-ba-general-concentration, hindi-urdu-minor, mathematics-major-bs, neuroscience-major-bs
- [ ] The sweep scripts live in the scratchpad; move them to `backend/pathfinder/tools/` or a slow-marked test
- [ ] Skipped requirements: show a "Not scheduled" marker on the Plan page after Accept (today it appears only in the preview and in the audit)

## Data gaps found while parsing programs
- [ ] ~70 course codes appear on program pages but not in the catalog (retired or cross-list variants, e.g. CHEM 102H, ASIA/GEOG/WGST 447, ARTH 267). Programs keep them; audits cannot match them. Decide: add aliases, or drop retired codes.
- [ ] Rule language cannot express: distinct-department counts ("at least two departments"), course-number digit patterns (Philosophy "second digit"), "at least N of M categories". Currently recorded as constraints/notes only, so the audit won't enforce them.
- [ ] Gen Ed exclusions ("not used for Global Language requirement") not expressible
- [ ] Engine/audit does not scope `program_sub_limit` constraints; check English Comparative and Contemporary European Studies
- [ ] asian-studies-minor parsed at low confidence (course list lives on the major page); rerun with the major page text

## Progress log
- Programs: 156 parsed by Sonnet subagents (8 per agent), all schema-valid, loaded as `needs_review`/`auto`; audit sanity check ran on all 201 with no crashes; backup of rules tables taken before load (scratchpad `rules_backup_before_load.sql`).
