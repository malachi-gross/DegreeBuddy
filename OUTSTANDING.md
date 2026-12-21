# Outstanding work (running list)

Add items as we find them; delete or move to "Done" when finished. Quick, related fixes are done in place and not listed.
Longer background lives in `STATUS.md`.

## Next session (start here)
Done in the DegreeBuddy session: rename (package, env vars with fallbacks, CSRF header, localStorage migration), brand (wordmark, home header and hero, school header lockup), audit modal and share dialog restyle, quick add-to-plan on catalog cards and sample-plan rows, sample plan as term grid, calendar (.ics) export, course import (paste transcript), AI advisor panel + `/advisor` API (needs `ANTHROPIC_API_KEY`; untested against the live API, covered by unit tests with a fake client).
Also done: dark mode (tokens in `globals.css`, toggle in the header, `data-theme` set before first paint), planner preferences (`max_credits`, `light_seasons` in `PlanOptions`, UI in the Auto-plan dialog; 3 new planner tests).
Also done: "What if I switch" comparison (`components/WhatIf.tsx`), header avatar chip, favicon, plan toolbar in two rows. Automated sweep (`unc` and `ncsu`, 1440/768/390, light and dark, 8 pages each): no horizontal overflow, no JS errors, no failed requests.
Still to do, in order:
1. Live test of the advisor with a real key.
2. Not covered by the sweep: signed-in flows in NC State, drag-and-drop on a phone, print preview in dark mode, the share view page (`/s/<token>`) in dark.
3. Run the planner tests with a Python that has `ortools` (the anaconda python skips them silently: use the venv in the scratchpad or `pip install ortools`).

## UI
Identity direction chosen: school-first (the school's color, name and monogram carry the page; "by DegreeBuddy" is a small credit). See `UI_REVIEW.md` for the review and the mockups' rationale.
- [x] Phase 1-3 done: school theme as config data (accent, deep, on_accent, tint, short_name, monogram; contrast-tested), Zilla Slab + Public Sans, custom Select/Checkbox/Radio (Radix Select), new button hierarchy, flat 2px-ink look, school-colored header, one dismissible preview strip, independence disclaimer footer, phone header fixed
- [ ] Phase 4, page rework. DONE: plan board (compact rows, folded free electives, icon status menu, legend, consistent dialogs). DONE: catalog filters (level, requirement it counts toward) with plain-language Gen Ed labels from school config. DONE: programs grouped by degree with concentrations, program detail header and requirement list. TODO: quick add-to-plan from catalog cards (course page already has it), sample plan as a term grid, audit modal and share dialog polish (home page with school choice and sign-in refresh are done)
- [x] Program color palette on the board: school accent, then fixed colors; legend shows them
- [ ] Name: "DegreeBuddy" not checked for existing products or trademarks
- [ ] School logos (Wikimedia Commons SVGs: UNC interlocking NC (recolored white), NC State block S) are in use; you are handling permission. Revisit before any public launch
- [ ] Mockups never covered phone layouts for the home page or dark mode
- [x] Tag legend on the plan board
- [ ] Header polish: accent gradient, avatar chip for the signed-in user
- [ ] Dark mode (CSS tokens)
- [x] Catalog department filter (new `/editions/{id}/subjects`)
- [x] Catalog filters: level and requirement-it-counts-toward (done); credit-count filter still missing
- [x] Pill buttons converted to `Button` (icon-only close buttons, tabs and toggle tiles intentionally left)
- [ ] Add-to-plan from program sample-plan rows and catalog cards (course page already has it)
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
- [x] UNC Summer I/II split: not needed. DegreeBuddy plans by year, not by course section, so summer is one term.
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
All 200 audited programs plan (OK or with gaps) at 2027-fall, 8 terms, empty plan. Re-check after loading new rules: `python -m degreebuddy.tools.plan_sweep` (exit 1 if any program is infeasible, unverified, crashes or takes over 10 s).
Fixed, each with a regression test: course-count caps inside credit requirements (an intermittent ~25% verification failure in pharmaceutical-sciences-minor; the solver is multithreaded, so one sweep run is not proof: run suspicious programs 100 times), conditions a student can meet (standing, major) no longer block planning, selections with nothing schedulable are skipped, `sub` maximums, candidate crowding for `sub` slices, practicums named by code, unschedulable requirements (skipped and reported), prerequisite depth, program credit totals, repeatable courses (engine and planner), `course_order`, solver gap.
- [x] Infeasible programs no longer fail: if the plan is infeasible even with 8 more terms, the planner finds the conflicting requirements with solver assumptions, leaves them out, lists them as skipped, and re-solves (`generate_plan`; at most 6 skipped keys get minimised). A program that merely needs more terms than allowed still reports infeasible.
- [x] Also found by NC State: a selection whose catalog members cannot reach the required count or credits is skipped; a course whose only alternatives are permission or missing courses is skipped; `mutually_exclusive` constraints ("credit for either, not both") are now enforced by the planner; a course no longer satisfies its own "another MA 400+ course" requisite; **corequisites** (`concurrent_only` timing) are now satisfied by the course taken in the same or an EARLIER term, in both the engine and the planner. Decision to confirm: the old strict reading (same term only) made the MAE 201 / PY 208 / MA 241 / MA 242 chain impossible, so 14 NC State engineering/physics programs could not be planned; every registrar accepts a corequisite already completed.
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
Crawled 637 pages (catalog.ncsu.edu, robots.txt obeyed, 1.2 s apart), loaded as a draft edition: 4,279 courses (graduate-only 600+ skipped), 413 programs, GEP framework. Rules parsed for all 413 programs (every major, minor, certificate, "other" and all 175 concentrations) + the GEP framework (Sonnet subagents, `needs_review`): 48 high, 305 medium and 59 low confidence. Requisite rules loaded for 1,353 distinct texts (2,270 courses); 426 courses still have unparsed requisite text. All 412 plan (`python -m degreebuddy.tools.plan_sweep --school ncsu`; UNC still 200 of 200).
Leaks of UNC assumptions found and fixed by adding the second school: one-letter subject codes (E 115) were rejected by three patterns; the planner treated "Junior standing" / "major or approval" requisites as permission-only; a required selection with no schedulable course made the plan infeasible instead of skipped; `plan_sweep` hard-coded UNC's engine config; the frontend used the first school with an edition; accent text color assumed a light accent.
- [ ] Human spot-check of the NC State parse, starting with the 59 low-confidence programs. Many NC State pages print only GEP rows and elective pools with no counts (aerospace/civil/environmental/industrial/nuclear/paper-science/biomedical/chemical/biological engineering, history-bs, sport-management, several Fisheries/Wildlife/Forest Management concentrations, German Studies); those carry placeholder minimums (`min_courses: 1`) and the audit is not trustworthy for them. Better source: the department pages or degree-audit sheets, not the catalog page.
- [ ] 426 NC State courses referenced by concentration pages still have unparsed requisite text (second requisite round); batches with a few low-confidence texts were left unparsed on purpose
- [ ] Planner: intermittent `failed_verification` (about 40%) for nutrition-sciences-bs-applied-nutrition-concentration. Two electives pools overlap (FS 557); the audit engine assigns a shared course greedily, the planner assumes an optimal split. Fix in the engine allocator (maximum matching), not the planner.
- [ ] Planner relaxation fallback (below) can skip many requirements in one go when a page's data is badly stale (German education concentration skips 30); consider surfacing "this program's data needs review" instead of a long list
- [ ] Concentrations are separate programs (`kind=concentration`) that add to a major; students cannot yet pick "major + concentration" as one choice, and the planner treats each as standalone. Needs a design decision (link concentration to parent program).
- [ ] Program pages cite codes that are not in the catalog (ST 115/215/216/440..., PSY 201, ZO 160, MB 351, PCC 203); the planner skips and reports them
- [ ] GEP: 6 categories have no course tag (Intro Writing, Communication in the Major, Computer Literacy, World Language, Additional Breadth, GEP Elective); "two different prefixes" and lab rules are not expressible
- [ ] Degree total assumed 120 credits for NC State; real totals differ by program (program-stated totals override when parsed)
- [ ] Dev sign-in override (`DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL`) always signs into the first school; add a way to choose in dev
- [ ] Board hint says "in an earlier term" even when the requisite allows the same term (corequisites)
- [ ] Graduate-only (600+) NC State courses are dropped on load; decide if graduate planning is ever in scope
- [ ] Duke was not tried (bulletins.duke.edu did not respond from this machine)

## Progress log
- Programs: 156 parsed by Sonnet subagents (8 per agent), all schema-valid, loaded as `needs_review`/`auto`; audit sanity check ran on all 201 with no crashes; backup of rules tables taken before load (scratchpad `rules_backup_before_load.sql`).

- [ ] Some UNC course titles carry a trailing attribute code scraped from the catalog (e.g. "AAAD 199 ... Studies, FC-GLOBAL"); strip in the adapter
