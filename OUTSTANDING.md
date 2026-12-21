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
- [x] Second school: NC State loaded as a proof of the adapter abstraction, see "Second school" below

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
Fixed, each with a regression test: course-count caps inside credit requirements (an intermittent ~25% verification failure in pharmaceutical-sciences-minor; the solver is multithreaded, so one sweep run is not proof: run suspicious programs 100 times), conditions a student can meet (standing, major) no longer block planning, selections with nothing schedulable are skipped, `sub` maximums, candidate crowding for `sub` slices, practicums named by code, unschedulable requirements (skipped and reported), prerequisite depth, program credit totals, repeatable courses (engine and planner), `course_order`, solver gap.
- [ ] Planner does not model: track exclusivity (Spanish for the Professions), "distinct departments" and other constraints recorded as notes; audits report them as "not checked"
- [ ] Sweep timing is noisy while other jobs run; asian-studies-major-ba-general-concentration and greek-minor take 11-12 s

- [ ] Skipped-requirement note is session-only (not stored with the plan); the audit shows the items permanently

## Data gaps found while parsing programs
- [ ] ~70 course codes appear on program pages but not in the catalog (retired or cross-list variants, e.g. CHEM 102H, ASIA/GEOG/WGST 447, ARTH 267). Programs keep them; audits cannot match them. Decide: add aliases, or drop retired codes.
- [ ] Rule language cannot express: distinct-department counts ("at least two departments"), course-number digit patterns (Philosophy "second digit"), "at least N of M categories". Currently recorded as constraints/notes only, so the audit won't enforce them.
- [ ] Gen Ed exclusions ("not used for Global Language requirement") not expressible
- [ ] Engine/audit does not scope `program_sub_limit` constraints; check English Comparative and Contemporary European Studies
- [ ] asian-studies-minor parsed at low confidence (course list lives on the major page); rerun with the major page text

## Second school: NC State (done as a proof; draft edition, dev database only)
Crawled 637 pages (catalog.ncsu.edu, robots.txt obeyed, 1.2 s apart), loaded as a draft edition: 4,279 courses (graduate-only 600+ skipped), 413 programs, GEP framework. Rules parsed for 10 programs + the GEP, and requisite rules for 581 distinct texts (1,138 courses). All 10 programs plan (`python -m pathfinder.tools.plan_sweep --school ncsu`).
Leaks of UNC assumptions found and fixed by adding the second school: one-letter subject codes (E 115) were rejected by three patterns; the planner treated "Junior standing" / "major or approval" requisites as permission-only; a required selection with no schedulable course made the plan infeasible instead of skipped; `plan_sweep` hard-coded UNC's engine config; the frontend used the first school with an edition; accent text color assumed a light accent.
- [ ] Parse the rest: 59 majors, 121 minors, 33 certificates, 14 "other" and 175 concentrations have no rules; about 1,100 distinct requisite texts are unparsed (courses show "requisites cannot be fully checked")
- [ ] Concentrations are separate programs (`kind=concentration`) that add to a major; students cannot yet pick "major + concentration" as one choice, and the planner treats each as standalone. Needs a design decision (link concentration to parent program).
- [ ] Program pages cite codes that are not in the catalog (ST 115/215/216/440..., PSY 201, ZO 160, MB 351, PCC 203); the planner skips and reports them
- [ ] GEP: 6 categories have no course tag (Intro Writing, Communication in the Major, Computer Literacy, World Language, Additional Breadth, GEP Elective); "two different prefixes" and lab rules are not expressible
- [ ] Degree total assumed 120 credits for NC State; real totals differ by program (program-stated totals override when parsed)
- [ ] Dev sign-in override (`PATHFINDER_DEV_ALLOW_ANY_EMAIL`) always signs into the first school; add a way to choose in dev
- [ ] Board hint says "in an earlier term" even when the requisite allows the same term (corequisites)
- [ ] Graduate-only (600+) NC State courses are dropped on load; decide if graduate planning is ever in scope
- [ ] Duke was not tried (bulletins.duke.edu did not respond from this machine)

## Progress log
- Programs: 156 parsed by Sonnet subagents (8 per agent), all schema-valid, loaded as `needs_review`/`auto`; audit sanity check ran on all 201 with no crashes; backup of rules tables taken before load (scratchpad `rules_backup_before_load.sql`).
