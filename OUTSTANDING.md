# Outstanding work (running list)

Add items as we find them; delete or move to "Done" when finished. Quick, related fixes are done in place and not listed.
Longer background lives in `STATUS.md`.

## UI
- [ ] Tag legend on the plan board (which color = which program / Gen Ed / Elective)
- [ ] Header polish: accent gradient, avatar chip for the signed-in user
- [ ] Dark mode (CSS tokens)
- [x] Catalog department filter (new `/editions/{id}/subjects`)
- [ ] Catalog filters still missing: credits, level, gen-ed attribute
- [x] Pill buttons converted to `Button` (icon-only close buttons, tabs and toggle tiles intentionally left)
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
- [ ] ICS (calendar) export of a plan. Share links (`/s/<token>`, read-only snapshots, 90-day expiry, revocable) and print / Save as PDF are done.
- [ ] Share links: signed-out students cannot create one (needs an account); no cleanup job for expired shares yet
- [ ] Production mailer for sign-in emails. Decision: use Resend (later; needs an API key and a verified sending domain)
- [ ] AI advisor chat (needs LLM key). Open design question: how much of the plan and audit the model may see
- [x] UNC Summer I/II split: not needed. Pathfinder plans by year, not by course section, so summer is one term.
- [ ] Second school (Duke or NC State) to prove the adapter abstraction. In discussion, see "Second school" below

## Product gaps (not yet scheduled)
- [ ] Planner has no "what if I switch majors" comparison and no per-term preferences (light spring, no 8am, max credits per term)
- [ ] No transfer-credit or AP equivalency lookup; students enter those courses by hand
- [ ] No advisor or admin view of student plans
- [ ] No publish gate for the draft edition (the UI shows a "Developer preview" banner on draft editions)
- [ ] No deploy setup (hosting, environments, secrets, CI)
- [ ] 4 programs still without rules (see Data / product)

## Hygiene
- [x] `npm run build` passes (run from a copy in the scratchpad so the dev server's `.next` is untouched; do the same next time)
- [ ] Retire old `frontend/`, `backend/backend.py`, `backend/app/`; rotate keys in old `.env` files
- [ ] Program parse results (197 files) and `programs_review.md` are in `spike/data/unc/parsed/` but `spike/data/` is gitignored, so they exist only on this disk and in Postgres. Decide whether to track them (about 1.7 MB) or back them up
- [ ] Course requisite parse results (40 `result_*.json` files) still only in the old scratchpad
- [x] `.DS_Store` untracked and ignored

## Auto-planner coverage
All 200 audited programs plan (OK or with gaps) at 2027-fall, 8 terms, empty plan. Re-check after loading new rules: `python -m pathfinder.tools.plan_sweep` (exit 1 if any program is infeasible, unverified, crashes or takes over 10 s).
Fixed, each with a regression test: `sub` maximums, candidate crowding for `sub` slices, practicums named by code, unschedulable requirements (skipped and reported), prerequisite depth, program credit totals, repeatable courses (engine and planner), `course_order`, solver gap.
- [ ] Planner does not model: track exclusivity (Spanish for the Professions), "distinct departments" and other constraints recorded as notes; audits report them as "not checked"
- [ ] asian-studies-major-ba-general-concentration takes about 11 s (largest candidate pool); everything else is under 9 s
- [ ] Skipped-requirement note is session-only (not stored with the plan); the audit shows the items permanently

## Data gaps found while parsing programs
- [ ] ~70 course codes appear on program pages but not in the catalog (retired or cross-list variants, e.g. CHEM 102H, ASIA/GEOG/WGST 447, ARTH 267). Programs keep them; audits cannot match them. Decide: add aliases, or drop retired codes.
- [ ] Rule language cannot express: distinct-department counts ("at least two departments"), course-number digit patterns (Philosophy "second digit"), "at least N of M categories". Currently recorded as constraints/notes only, so the audit won't enforce them.
- [ ] Gen Ed exclusions ("not used for Global Language requirement") not expressible
- [ ] Engine/audit does not scope `program_sub_limit` constraints; check English Comparative and Contemporary European Studies
- [ ] asian-studies-minor parsed at low confidence (course list lives on the major page); rerun with the major page text

## Second school
- [ ] Decide the school (Duke or NC State) and what catalog access looks like; check robots.txt and terms before crawling
- [ ] Find out what the UNC adapter hard-codes (course code pattern, gen-ed vocabulary, term calendar, email domains, requisite and program page formats) and move it into school config

## Progress log
- Programs: 156 parsed by Sonnet subagents (8 per agent), all schema-valid, loaded as `needs_review`/`auto`; audit sanity check ran on all 201 with no crashes; backup of rules tables taken before load (scratchpad `rules_backup_before_load.sql`).
