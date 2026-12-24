# Outstanding work (running list)

Grouped by the phases in `ROADMAP.md` (section 9). Add items as we find them; delete them when done (git history keeps the record). Quick, related fixes are done in place and not listed. Background on what exists: `STATUS.md`. Pilot target: a working UNC and NC State pilot in early March 2027. Duke is built three-school-ready; go or no-go for the pilot at the end of Phase 3.

## Launch readiness (23 Dec 2026)
- [x] Programs say who checked their rules (`trust` in the API: reviewed, unreviewed, low). Low-confidence programs show no percentage and Auto-plan refuses them until a person approves the rule (`status = approved`)
- [x] The plan page warns when the student's catalog year is missing
- [x] Publishing a catalog year no longer archives the others
- [x] CI (`.github/workflows/ci.yml`): tests, build, typecheck, lint. Still to do: make it required before deploys (GitHub branch protection, Railway "Wait for CI")
- [ ] Swaps, backups and registration day still say "checked against your degree audit" for programs with low-confidence rules
- [ ] A command to record a review (who, when, source) and approve or reject a program's rules

## New-student test (23 Dec 2026)
A full walkthrough as a UNC freshman. Regression tests: `tests/test_true_100_percent.py` (the first half replays the real plan).
Built, not deployed. Nothing needs re-parsing or loading: corrections to stored rules ship with the code (`core/fixes.py`, `schools/<school>/rule_fixes.py` and `pairs.json`).
- [ ] After deploying, run `python -m degreebuddy.tools.sync_schools` (first with `--dry-run`): the UNC and Duke search nicknames are read from the stored school settings
- [x] Swaps for a full class no longer offer exam-credit, permission-only or restricted courses
- [x] Paired courses ("CHEM 102 & 102L") are required together: UNC 175 pairs in 48 programs, NC State 331 in 110. `tools/find_pairs.py` rebuilds the lists for a new catalog year
- [x] UNC general education: one course per Focus Capacity, one first-year seminar in the whole degree, first-year requirements in year one
- [x] What we cannot check (First-Year Launch sections, divisions, "approved" lists) reads "confirm", never "done", and holds the percentage at 99
- [x] Auto-plan starts at the next open term, skips exam-only, permission-only and restricted courses, respects repeat limits, says "Partial plan" and how many credits are blank, names courses with a prerequisite problem and can move them
- [x] Setup, Undo, program search ("comp sci"), "Right now" card, "Why is this here?", Move to, 44 px controls, warning wording
- [x] `plan_sweep` also fails a plan for past terms, courses nobody can register for, late first-year requirements, and 100% with something short. 23 Dec: UNC 200 programs run, 4 flagged, 2 of them crashes (fixed; the last 50-program sample was clean); NC State 69 of 70 and Duke 39 of 40 (the other two are low-confidence programs, where Auto-plan is off)
- [ ] Run the sweep over **all** NC State and Duke programs against the real database: the samples above had no prerequisites loaded
- [ ] Read by a person against the catalog, because the page uses the same course two ways: EXSS 175 (psychology BA/BS), BIOL 422, BIOL 451, CHEM 101 (environmental-science-bs, physics-major-ba), EMES 442, ENEC 324, ENGL 693H; NC State ECI 204 & ED 204, BCH 455 & BCH 555
- [ ] `environmental-studies-major-ba`: the four B.A. concentrations are required even on the Sustainability Track, so about 1 plan in 8 fails our own check. Auto-plan now tries again with another plan, but the rule is wrong
- [ ] Health programs that need only 6 of the 9 Focus Capacities, and the Supplemental General Education overlap rule, are not modelled
- [ ] A repeatable course can fill only one slot in a "one course each" group
- [ ] Duke's pages come from another system; nobody has looked for paired courses there
- [x] The review dashboard shows the rules with these corrections, the way students get them
- [ ] Help filling blank electives (suggest a minor, a two-for-one course or an interest): many plans have 60 or more blank credits
- [ ] AP scores: setup now asks for AP credit, but the student must know which course the score counts as

## Traffic and packages (24 Dec 2026)
- [x] Auto-plan and replacements wait in line instead of refusing the third student. Local test, 14 Auto-plans at once with 40 replacement lookups and 60 students editing: 2 of 14 served before, 14 of 14 now (slowest 17 s on an 11-core laptop)
- [x] Limits are per browser, with a much looser one per network, so a campus on shared Wi-Fi is not one visitor. The address comes from Railway's `X-Real-IP`, not from a header visitors can write
- [x] `npm audit`: 0. Python versions pinned with checksums (`requirements.lock`)
- [ ] `pillow` 13.0.0 has CVE-2026-137940 with no fixed version yet (24 Dec 2026). It needs `ImageMath`, which we do not call. Check again when a new version is out
- [ ] Measure Auto-plan on the real server size: Railway is slower than the laptop above, and nobody has load-tested it. Use a staging copy, never production
- [ ] Resend's free plan has a daily and a monthly cap on emails. Check it against launch-day sign-ins

## NC State pages read again (24 Dec 2026)
41 of the 59 low-confidence NC State programs had no required courses, because the page prints them as a semester grid (35) or on a tab with another name (6). Both are read now. The new rules ship with the code (`schools/ncsu/rereads.json`, written by `tools/reread_ncsu.py`), so the database is unchanged and the programs stay "low" until a person approves them.
- [ ] Approve the 41 in the review dashboard. Read by hand, so check these most closely: biochemistry-bs, computer-science software engineering, electrical-engineering digital circuits, paleontology-minor, professional-writing-certificate, german-certificate
- [ ] Not checked by the audit: biomedical engineering's "no more than two groups" of specialty electives; civil engineering's two design electives in different areas
- [ ] Required courses that NC State's own course pages do not list (E 102, FLE 101, ENV 100 and 101, several NE, PRT, FOR and GIS courses): the program pages name them, so Auto-plan skips and reports them. Ask the registrar, or add them by hand
- [ ] About 18 low-confidence pages remain: around 10 have no requirements at all (hide them from the major picker?), the rest are low for other reasons

## Phase 0: map the code and pin down what works
- [x] Code map and gap analysis (`ROADMAP.md` section 0, `STATUS.md` section 3)
- [x] P0 reproduced offline and pinned by `backend/degreebuddy/tests/test_p0_caps.py` (5 strict xfail tests, plus audit behaviour that must survive). They flip to passing when Phase 1 lands; strict mode then forces the markers to be removed
- [ ] Still wanted: real-plan fixtures. The plan that exposed P0 (UNC computer science + neuroscience minor) was seen on the live site and is not in the repo. Export it from the app (or save it from an account) into `backend/degreebuddy/tests/fixtures/`, plus one NC State and one Duke plan
- [ ] `test_course_that_many_others_need_is_placed_early` fails about 1 run in 6 (2 of 12 on the code of 23 Dec 2026): the solver is not deterministic. CI retries failures once; make the test or the solver stable
- [ ] The frontend has no test runner, so minor tracking on the board and duplicate blocking in the UI are unprotected. Backend equivalents are covered (`test_engine.py`, `test_accounts.py`)
- [ ] Record the registrar permission already received (which schools and offices, what is allowed, rate limits, date) in `ROADMAP.md` section 12; this also covers the UNC archive crawl noted under "Catalog years" below

## Phase 1: make plans trustworthy (exit test reopened 23 Dec 2026, see "New-student test"; earlier work below)
Done (code, tests in `test_p0_caps.py`, `test_planner.py`, `test_api.py`):
- [x] **P0 caps.** The audit evaluates program-wide limits and reports courses over a cap that nothing else uses as `no_credit` (API: top-level `no_credit` on `/audit` and on generated plans; the plan page leaves them out of the degree total and says so). `audit_programs` decides across ALL tracked programs, because a course over a limit in one program but used by another still earns credit. The planner caps capped requirements, models program-wide limits, and `generate_plan` re-solves when the audit still finds a course that earns no credit. A course is only flagged if it has no other role: not named by a tracked requirement, not in another pool, not a prerequisite of a course in the plan
- [x] Validity invariant in `tools/plan_sweep.py`: each program is planned together with the school's gen-ed framework and fails the sweep if a plan contains a course that earns no credit or exceeds a limit. (The old sweep skipped the gen-ed framework, which is where UNC's seminar and LFIT caps live, so it never saw this bug.) The sweep also now picks the newest catalog year instead of the highest edition id
- [x] P1 Reload: the plan page waits for the program list, so the plan, names and gen-ed tab appear together and raw slugs never render
- [x] P1 Programs list: one joined query plus a 5-minute cache (it lazy-loaded every program's rules one by one); optional startup cache warming (`DEGREEBUDDY_WARM_CACHE=1`, see DEPLOY.md)
- [x] P1 Courses with many dependents are placed early (objective term in `planner/generate.py`, `_dependents`): COMP 110 was in the fourth semester on a real CS plan, now the second; fast mode now finishes the same plan in one term fewer
- [x] Pool matching was O(courses x codes) per requirement (26 million calls on one program); cached with `CatalogView.code_union`. asian-studies-major-ba-general-concentration went from 13 s to 2.4 s (a known slow program in the old notes)
- [x] P2 Course search ignores spaces, hyphens and case (`comp550`, `COMP-550`)
- [x] P2 A requirement met only by planned courses reads "Planned", never "Done" (`StatusChip`); header summary lists heavy-load terms; "Not scheduled" items say why and what to do (`SkippedList`)
- [x] P3 Escape closes the Import dialog from anywhere and focus returns to the menu button (`lib/useDialog.ts`, reusable for the other dialogs)

Phase 1 results (22 Dec 2026, restored copy of the real catalogs, `plan_sweep` with each program planned together with its school's gen-ed framework):
- **Exit criterion met:** 769 programs (UNC 200, NC State 412, Duke 157): **0 plans** contain a course that earns no credit or exceeds a limit. Before the fix, 10 of 30 real runs of "computer science + gen-ed" scheduled more than one first-year seminar, and a manual run showed three LFIT courses; now every run has exactly one LFIT and no wasted credit.
- Statuses: UNC 199 planned + 1 infeasible; NC State 406 planned + 6 `failed_verification`; Duke 157 of 157 (11 "ok", 146 "with gaps"). Median time per program: UNC 1.9 s, NC State 1.1 s, Duke 0.1 s.
- The remaining flags are **not caused by this work** (checked against the unmodified code):
  - `romance-languages-major-ba-hispanic-literatures-cultures`: infeasible within 8 terms when planned with gen-ed (language sequence plus Global Language). Allow more terms or look at the rule data
  - 6 NC State programs sometimes fail with prerequisite errors on upper-level courses (design-studies-ba and its business concentration, english-ba-film-concentration, agricultural-education-bs-agricultural-business-concentration, two mathematics-education programs). Over 6 runs each: old code failed 16 of 36, new code 9 of 36. The old sweep never combined programs with gen-ed, so it did not see these
  - `real-estate-minor` takes about 16 s in the solver on both old and new code
- The Phase 1 UI changes have since been clicked through in a browser at 390 and 1440 px (light and dark) during the later QA passes; the build passes.

Still open in Phase 1:
- [ ] **Decision needed (yours):** today a course that only fills a capped requirement (a second first-year seminar, a second LFIT course) is reported as "earns no credit" and left out of the degree total. For LFIT and seminars that matches what you saw in UNC's own audit. But the data cannot tell those apart from an ordinary course that happens to carry the same tag (UNC's "First-Year Launch" courses are normal intro courses), so a manual plan could be told a real course earns nothing. Alternative: say only "does not count toward this requirement" and keep the credits in the total
- [ ] 29 UNC `max_credits_in_scope` constraints (and similar) are text only, with no machine-readable `limits`, so neither the audit nor the planner can enforce them (e.g. "no more than one first-year seminar among the eight major courses" for the Asian studies concentrations). The rule parser prompt and the re-parse of those programs are needed; until then they stay "not checked automatically"
- [ ] A minimum that spans alternative tracks (english-comparative-major-ba) is not fully planned: the plan is returned as "verified with gaps" with the limit listed, not failed
- [x] **P0** Auto-plan does not use courses with no offering record (Phase 3)
- [x] `CatalogCache` serves a view older than 10 minutes at once and rebuilds it in the background; concurrent first requests share one build. Newly loaded rules or offering history appear on their own within about 10 minutes (restart the API only after changing planner code). The programs-list cache lives 5 minutes
- [ ] Run the planner tests with a Python that has `ortools` (the anaconda python skips them silently; use `backend/.venv`)

## Phase 2: school packs (built, not yet deployed; see notes)
- [x] `SchoolConfig` extended (not a new format): `portal`, `registration`, `supports`, `equivalents`, `sharing_rules`, `sample_plan`; `SchoolConfig.snapshot()` is the one place that lists what is copied into `School.config`
- [x] Theme sync: `python -m degreebuddy.tools.sync_schools [--dry-run]` refreshes `School.config` from `schools/*/config.py` for schools already in the database. **Run it once after this deploys** (needs the production `DATABASE_URL`); until then the landing hero shows a generic sample plan
- [x] School names out of the frontend: sample plans now come from each pack (`schools/*/sample.py`), unit counts from the calendar; `beforeLabel` already used the theme
- [x] Saved plans carry a format version (`v`); `api/plan_data.py` upgrades older plans when they are read, so none are discarded
- [x] Exit test: the fictional school works from a pack alone (`tests/test_phase2_pack.py`)
- [ ] Published equivalents as **data in the pack** exist (`Equivalent` with certainty and source) but nothing reads them yet: wire them into the importer and the course page in Phase 4, and fill UNC, NC State and Duke from their published tables
- [ ] Registration windows and cart names are empty until confirmed (registrar); `portal` names are filled in for the three schools
- [ ] Per-rule `source` (url, catalog year, text) for a "Why?" link, and `may_share_with` on rules: these change the rule language and the parsers, so they belong with the next rule-parser pass
- [x] Browser check of Phases 1 and 2 (22 Dec 2026, headless Chromium against a restored copy of the real catalogs, 1440 px light and 390 px dark): landing page per school (Duke "34 units", NC State and UNC "120 credits", their own sample courses), Auto-plan on CS + neuroscience + gen-ed (preview, "Planned" labels, Not scheduled reasons), the no-credit warning and total with 2 extra LFIT courses, Import dialog Escape and focus return; no overflow and no console errors. Found and fixed "1 credits". Not checked: 768 px, signed-in flows (plan versions are covered by the API tests), print, a real phone

## Phase 3: offering history (done for UNC and NC State; merged and loaded in production 22 Dec 2026)
- [x] Migration `0004`: `source_run`, `term`, `section` (with `linked_group` and `component` for Duke's linked lecture and discussion), `seat_reading` (unknown seats stay NULL), `offering_pattern`. Railway runs `alembic upgrade head` on deploy, so it applies itself; checked on Postgres (0003 to 0004) and against the models
- [x] `CourseSource` interface next to `SchoolAdapter` (`core/adapter.py`) and a school-neutral `SectionRow`; `offerings/store.py` stores a term (replace, dedupe, partial or empty terms never count as evidence), ingests a source term by term (a failing term is recorded and skipped), recomputes labels, and finds announced terms
- [x] `offering_label()` is `offerings.compute_pattern` (pure); the three UNC cases pass (COMP 110 every term, COMP 423 once in Spring 2026 = new, COMP 487 no record). When fewer than five terms are covered the thresholds scale, and with no coverage in one season there is no label at all
- [x] `python -m degreebuddy.tools.load_offerings --school unc FILE` loads a JSON file of sections (no network): this is how data gets in until a reader exists
- [x] Planner: no-record courses are not scheduled unless the student placed them (reported in "Not scheduled" with a reason), fall-only and spring-only courses stay in season, rare and new courses are avoided when anything else will do and listed with a "keep a backup" note, a published schedule beats history; `use_offerings` turns it all off
- [x] Labels on course pages and cards, worded as history; checked in a browser on a throwaway Postgres copy with synthetic sections (390 and 1440 px)
- [x] **UNC reader** (`schools/unc/history.py`, Historical Course Record) and **NC State reader** (`schools/ncsu/history.py`, class search; `TBD` times are "no fixed time"): both wait 1.2 s between requests, honor `robots.txt`, check the term on every row, retry 3 times, and fail the whole term rather than store a partial one. Seats are parsed but not stored. Registrar permission as stated: course and historical pages are covered; whether seat counts, a rate limit and a date are included is not confirmed. Run `read_history --school X --out FILE`, then `load_offerings --school X FILE`
- [x] Real data loaded (22 Dec 2026): UNC 10 terms (2022-spring to 2026-fall); NC State 11 terms (2022-spring to 2027-spring, the last announced). Label counts and COMP 110 / COMP 423 / COMP 487 checks match expectations
- [x] Cross-listing: offering and announced lookups are exact-code, so COMP 487 is "no recent record" even though INLS 509 runs every term
- [x] Plan-quality pass: filler picks prefer low-level, prerequisite-bearing, on-subject courses; graduate (600+) courses are penalised; difficulty is balanced across terms (`planner/quality.py`, `plan_sweep --quality`)
- [ ] Re-measure plan quality on the 40-program UNC sample: pool level, upper-level fillers and back-loading improved, but lone-subject picks (3.5 to 5.8) and load spread (0.05 to 0.17) rose; the runs also differ in history use, so the cause is unknown
- [ ] NC State plan quality is unmeasured (its programs name most courses); the six flaky programs now pass but the cause of the fix is unknown
- [ ] Duke reader behind `supports["offering_history"]` ("Show Open Classes Only" is on by default; instructor hidden)
- [ ] Refresh history before each registration period (re-run `read_history`, then `load_offerings`; production needs its own `DATABASE_URL`)
- [ ] "Keep a backup" in Auto-plan is still a note; the swap engine (Phase 4) can propose real backups
- [ ] Summer is not counted (only fall and spring labels)
- [ ] Check 20 courses per school against the public class search (not done)
- [ ] **Decision, mid-February:** is Duke in the pilot?

## Phase 4: Registration Day pilot
- [x] Swap engine (`planner/swap.py`): candidates from the pools and "one of" groups the course counted toward, each re-audited and re-validated; certainty "sure" or "check"; blocked candidates carry reasons. API `POST /plan/swaps`; UI lifebuoy button and dialog on the plan page (browser-checked at 390 and 1440 px)
- [x] "What if I don't get in?" labels (Critical, Watch, Flexible): `flexibility()`, API `POST /plan/flexibility`, Backups button per term. The label is the cost of taking the course later (graduation slips, other courses move, neither), not whether a replacement exists. Computed on request, not stored
- [x] "Take it later" option (`planner/wait.py`), always returned with its cost and applied from the swap dialog; dependents and corequisites move with it. Shown for information on `/register`, where it is not applied automatically
- [x] Welcome page for a first visit (start term, program, import or Auto-plan), import opens on top of it
- [ ] Swap and backup checks: a full plan with a Critical and a Watch case has not been tried in the browser (tried on a small test plan, and on the ENGL 105 case that led to the matching-requirement fix)
- [x] `registration_session` table (migration `0005`); every tap saved at once (version-checked, so two windows cannot overwrite each other); works without an account (token in the browser, only its hash stored; sessions last 30 days). API: `POST /editions/{id}/registration`, `GET /registration/{token}`, `POST /registration/{token}/tap` (`got_it`, `full`, `undo`, `skip`) and `/swap`. Order and reasons in `planner/registration.py`: graduation risk (Critical, Watch, Flexible), then how many planned courses depend on it, then fewest replacements. No seat data is used
- [x] `/register` page (plan page, More, Registration day): order with a reason for each, Got it / It's full, checked replacements, an all-set summary that can write the swaps back to the plan. Browser-checked at 390 px on UNC data
- [ ] Registration-day follow-ups: precompute the swaps before registration opens (they are worked out when a class is marked full, 1 to 3 s); corequisite fallout in swaps; the swap-apply path has only been exercised in the browser, not in an API test; a real run with students
- [ ] Seat readings on the server with age shown, back-off, per-school off switch; then alerts (cut first if time runs short)
- [ ] Exit: 20 students across UNC and NC State finish a practice run. Find out when Fall 2027 registration opens at UNC and NC State

## Phase 5 and 6
- [ ] Duke reader and linked sections (if not done in the pilot), audit import first with exam and score fields instead of the AP search (tune on NC State and Duke audits and transcripts; collect redacted samples into `samples/import/`, not committed)
- [ ] Two-for-one finder, life limits (terms away, caps, blocked hours, pre-med), syllabi
- [ ] Fourth school on a different student system; student paths after enough opt-ins

## UI and brand (open)
- [x] Quality-of-life pass (22 Dec 2026): searchable Department and Counts toward dropdowns (`SearchSelect`); catalog search, filters and page live in the address (Back, reload and shared links keep them); per-page tab titles (`useTitle`); named Track buttons, a sticky filter bar and larger tap targets on Programs and the catalog's Add button; landing stops touring other schools once one is chosen; course page grading text tidied
- [x] Plan page load: profiling showed the wait was the API building the catalog view, three times at once, on the first requests after a restart and again every 10 minutes (calendar, audit and validate each waited 3 to 5 s). Now one build is shared and an expired view is rebuilt in the background; steady state is about 1 s. The first requests after a deploy still wait for the one build (the startup warm-up starts it)
- [x] Programs page: tracked programs are pinned above the filters; every card has the same layout (concentrations open as a panel and never move the grid)
- [x] Landing page (22 Dec 2026): one band per school, each with a full four-year Computer Science plan checked against the catalog (120 credits UNC, 121 NC State, 34 units Duke), then the features section. The page is drawn from `frontend/lib/landing.json`, so it needs no API call. After changing a sample plan, theme or catalog run `python -m degreebuddy.tools.landing_snapshot` (from `backend/`); it refuses to write if a plan fails
- [x] Landing features (23 Dec 2026, `frontend/components/LandingFeatures.tsx`): one stage whose course pills move between four features: Auto-plan filling eight terms from a pile, a prerequisite map of the sample plan (routes and lanes written by `landing_snapshot`), the requirement each course fills, and swapping a full class. Plays through once by itself, stops when touched
- [x] Map view in My plan (23 Dec 2026, `components/PlanMap.tsx`, layout in `lib/routes.ts`, data from `POST /editions/{id}/plan/links`): a Terms / Map switch draws the student's own courses by prerequisite. A rule that names no course ("any 200-level MATH") draws no line. The catalog's course pages still list prerequisites only
- [x] **Audit is too generous (found 22 Dec 2026):** UNC CS B.S. still audits at 100% with both physics courses removed (GEOG 210I and COMM 113 are counted as the two science courses), and COMP 455 counts as both a core course and one of the five additional electives. The sample plans carry their own requirement map (`SAMPLE_INFO["covers"]`) because of this **Fixed and live 23 Dec 2026** (PR 4).
- [x] **Auto-plan returns an empty NC State plan (found 22 Dec 2026, live site):** computer-science-bs or economics-bs with general-education-program gives only free electives, 0% audits, and a message saying every requirement is satisfied. CSC 201, CSC 301, CSC 217 and E 102 are required by the CS program but missing from the loaded course list **Fixed and live 23 Dec 2026** (PR 3): in a run over all 769 programs, NC State programs with no courses went from 400 to 1.
- [ ] **Nine programs still get no courses from Auto-plan (23 Dec 2026):** `physics-bs` (NC State), `romance-languages-major-ba-hispanic-literatures-cultures` (UNC), and `u-hist-ab`, `u-iecp-c`, `u-ital-ab`, `u-mdvl-ab`, `u-mdvl-min`, `u-rus-min`, `u-ses-ab` (Duke; several of these pages keep their course lists in the degree audit system). `history-bs` (NC State) gets a plan that fails its final check. Six more NC State programs get only gen-ed courses: `ag-regulatory-science-minor`, `agricultural-entrepreneurship-minor`, `american-literature-minor`, `computer-science-bs-software-engineering-concentration`, `honorsbiology`, `landscape-architecture-minor`
- [x] Catalog (22 Dec 2026): Department and Counts toward filters take several choices at once (repeated `subject` and `attr` parameters, any-match, kept in the address); the Department filter sits with the other filters; Counts toward leads with the gen-ed code (e.g. FC-AESTH) with the full name as a subtitle and searches both; Level buttons follow each school's graduate cutoff (`graduate_from`: UNC and Duke 700, NC State 600; the API takes `level` for one hundreds digit and `level_min` for "and above")
- [ ] Production still needs `python -m degreebuddy.tools.sync_schools` so NC State's cutoff (and the other recent config fields) reach the live database; not run yet. Candidate follow-up: show the gen-ed code on catalog cards and the course page so they match the filter
- [ ] Still open from the crawl: the plan page has three `h1`s (print sheet and others); no jump-to-letter on the 93-card Programs list; course pages have no "what in my plan needs this" line and the long OR prerequisite lists have no "show more"; invalid-share and 404 pages are bare; the account page took 30 s to settle in one run (not reproduced)
- [ ] Re-check every page at 390 / 768 / 1440 after each UI change (real device emulation); the landing page was checked at 390, 768 and 1440 px on 22 Dec 2026 (the header at 768 px not separately); `npm run build` has not been re-run since the redesign; signed-in NC State flows, drag-and-drop on a phone, print preview in dark mode and the share view in dark are not covered by QA
- [ ] Name: "DegreeBuddy" not checked for existing products or trademarks
- [ ] School logos (Wikimedia Commons SVGs) and nicknames are in use; permission and brand rules unchecked. Revisit before any public launch
- [ ] Catalog filter by credit count is missing
- [ ] Dev note: after editing components, Next's dev server (Turbopack) can serve stale HTML and drop `data-theme`; restart `npm run dev`

## Later (backlog from before the roadmap, still valid)
The sections below were written before `ROADMAP.md`. Items there that overlap a phase above are tracked in that phase; the rest stay here.

## Data / product
- [x] Program rules for the 160 programs with none: 156 parsed and loaded as drafts (201 of 205 programs now have rules). Remaining 4: coaching-education-minor and sexuality-studies-minor (catalog pages say paused, no requirements), doctor-of-dental-surgery-dds, pharmd (professional degrees)
- [x] `has_rules` in `/editions/{id}/programs` now means "rules row exists, not rejected, has sections" (done; takes effect on API restart)
- [ ] Human spot-check of parsed rules before publishing. Start with `spike/data/unc/parsed/programs_review.md` (sorted lowest confidence first; the 11 `auto` programs are unverified too) (`spike/data/unc/eval/spot_check.md`, scratchpad sample)
- [ ] ~107 dangling course references not checked; 7 docs parsed under rule language v2 need a v3.1 re-run; 5 programs have `kind` NULL
- [ ] Ask unccatalog@unc.edu about bulk access before production

## Product features
- [x] ICS (calendar) export of a plan was built, then removed on purpose: DegreeBuddy is a four-year planner, not a semester-by-semester calendar tool (the code is in git history, `frontend/lib/ics.ts`). Share links (`/s/<token>`, read-only snapshots, 90-day expiry, revocable) and print / Save as PDF are done.
- [ ] Share links: signed-out students cannot create one (needs an account); no cleanup job for expired shares yet
- [ ] Production mailer for sign-in emails. Decision: use Resend (later; needs an API key and a verified sending domain)
- [x] AI advisor chat built (needs `ANTHROPIC_API_KEY`; live test pending). Open design question: how much of the plan and audit the model may see
- [x] UNC Summer I/II split: not needed. DegreeBuddy plans by year, not by course section, so summer is one term.
- [x] Second school: NC State loaded as a proof of the adapter abstraction, see "Second school" below

## Product gaps (not yet scheduled)
- [x] "What if I switch majors" comparison, credit cap per term and light seasons are done. Still missing: "no 8am" (needs section times)
- [ ] No transfer-credit or AP equivalency lookup; students enter those courses by hand
- [ ] No advisor or admin view of student plans
- [ ] No publish gate for the draft edition (the UI shows a "Developer preview" banner on draft editions)
- [ ] 4 programs still without rules (see Data / product)

## Brand and launch
- [ ] Share image and favicon only checked in headless Chrome; check a real link preview after deploy

## Hygiene
- [x] `npm run build` passes (run from a copy in the scratchpad so the dev server's `.next` is untouched; do the same next time)
- [x] Old v1 `frontend/`, `backend/backend.py`, `backend/app/` and `backend/database/` were deleted (still in git history). Still to do: rotate keys that were in the old `.env` files
- [ ] Program parse results (197 files) and `programs_review.md` are in `spike/data/unc/parsed/` but `spike/data/` is gitignored, so they exist only on this disk and in Postgres. Decide whether to track them (about 1.7 MB) or back them up
- [ ] Course requisite parse results (40 `result_*.json` files) still only in the old scratchpad
- [x] `.DS_Store` untracked and ignored

## Auto-planner coverage
All 200 audited programs plan (OK or with gaps) at 2027-fall, 8 terms, empty plan. Re-check after loading new rules: `python -m degreebuddy.tools.plan_sweep` (exit 1 if any program is infeasible, unverified, crashes or takes over 10 s).
Fixed, each with a regression test: course-count caps inside credit requirements (an intermittent ~25% verification failure in pharmaceutical-sciences-minor; the solver is multithreaded, so one sweep run is not proof: run suspicious programs 100 times), conditions a student can meet (standing, major) no longer block planning, selections with nothing schedulable are skipped, `sub` maximums, candidate crowding for `sub` slices, practicums named by code, unschedulable requirements (skipped and reported), prerequisite depth, program credit totals, repeatable courses (engine and planner), `course_order`, solver gap.
- [x] Infeasible programs no longer fail: if the plan is infeasible even with 8 more terms, the planner makes every requirement optional, keeps as many as can be met together, lists the others as skipped, and re-solves (`generate_plan`). (Until 22 Dec 2026 it used the solver's conflict set, which can name every requirement: with the NC State gen-ed rules, plans came back as all free electives while the message said everything was satisfied. `plan_sweep` now fails a plan whose audit is at 0%.) A program that merely needs more terms than allowed still reports infeasible.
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

## Audit: courses that must not count twice (23 Dec)
Fixed: a lecture + lab bundle filter used to match every course, and "additional" requirements counted courses the program already used. The wording rule is in `engine/additional.py`; the audit and the planner share it.
Decided 23 Dec: plain elective pools ("Four biology electives") refuse the courses their own section requires by name; a spare option of "one of these", running totals ("Total of eight major courses"), free electives and category pools still share. A pool holding nothing but named courses is left alone (EXSS 593 may be repeated). 83 programs have such a pool (23 UNC, 55 NC State, 5 Duke).
- [ ] When two either/or tracks tie, the audit may pick the one whose courses an "additional" requirement needs, and report that requirement unmet (environmental-studies-major-ba, now and then). It errs strict, never false "met".
- [ ] The planner now and then reports `failed_verification` where an "additional" pool overlaps a "one of" group or another pool (biology quantitative track about 1 in 4 runs, sociology-ba about 1 in 8, sociology-bs about 1 in 20). Same rate before and after the elective change.
- [ ] `/pool/courses` now returns `take_with` for a lecture or lab that counts only with its partner; the website does not show it yet.

- [x] Two regressions from the stricter audit, found by re-planning every program (23 Dec 2026): German Studies (NC State) and Jewish Studies (UNC) plans that met their rules were reported as failing. The audit now frees several contested courses at once, lets a pool give up a course it does not need, and a half-finished option no longer claims courses when the choice may be met by approval
- [ ] The planner can count a choice option as finished when one of its courses cannot be scheduled ("Classical Hebrew" as RELI 211 alone), so UNC Jewish Studies plans sometimes leave core electives open, and about 1 in 4 on the live site still fail the final check (it was 5 in 6). The student is told either way

## Second school: NC State (done as a proof; draft edition, dev database only)
Crawled 637 pages (catalog.ncsu.edu, robots.txt obeyed, 1.2 s apart), loaded as a draft edition: 4,279 courses (graduate-only 600+ skipped), 413 programs, GEP framework. Rules parsed for all 413 programs (every major, minor, certificate, "other" and all 175 concentrations) + the GEP framework (Sonnet subagents, `needs_review`): 48 high, 305 medium and 59 low confidence. Requisite rules loaded for 1,353 distinct texts (2,270 courses); 426 courses still have unparsed requisite text. All 412 plan (`python -m degreebuddy.tools.plan_sweep --school ncsu`; UNC still 200 of 200).
Leaks of UNC assumptions found and fixed by adding the second school: one-letter subject codes (E 115) were rejected by three patterns; the planner treated "Junior standing" / "major or approval" requisites as permission-only; a required selection with no schedulable course made the plan infeasible instead of skipped; `plan_sweep` hard-coded UNC's engine config; the frontend used the first school with an edition; accent text color assumed a light accent.
- [ ] Human spot-check of the NC State parse, starting with the 59 low-confidence programs. Many NC State pages print only GEP rows and elective pools with no counts (aerospace/civil/environmental/industrial/nuclear/paper-science/biomedical/chemical/biological engineering, history-bs, sport-management, several Fisheries/Wildlife/Forest Management concentrations, German Studies); those carry placeholder minimums (`min_courses: 1`) and the audit is not trustworthy for them. Better source: the department pages or degree-audit sheets, not the catalog page.
- [ ] 426 NC State courses referenced by concentration pages still have unparsed requisite text (second requisite round); batches with a few low-confidence texts were left unparsed on purpose
- [ ] Planner: intermittent `failed_verification` (about 40%) for nutrition-sciences-bs-applied-nutrition-concentration. Two electives pools overlap (FS 557); the audit engine assigns a shared course greedily, the planner assumes an optimal split. Fix in the engine allocator (maximum matching), not the planner.
- [ ] Planner relaxation fallback (below) can skip many requirements in one go when a page's data is badly stale (German education concentration skips 30); consider surfacing "this program's data needs review" instead of a long list
- [ ] Concentrations are separate programs (`kind=concentration`) that add to a major; students cannot yet pick "major + concentration" as one choice, and the planner treats each as standalone. Needs a design decision (link concentration to parent program).
- [x] "GEP Health and Exercise Studies" asked for subject `HES`, which the catalog has split up (23 Dec 2026): the NC State pack now lists `renamed_subjects`, applied to rules when a catalog loads (an older edition that still has HES keeps its rule). Checked against the GEP page ("HES 100-level (Fitness and Wellness)"; only HESF has 100-level courses). Other subjects that rules name and the catalog lacks: DSA, BSC, DSC, GPH, GGA (about 35 programs), replacements not confirmed
- [x] ENG 101 was left out of every plan because its only requisite is "Placement via English Department guidelines" (23 Dec 2026): a course gated only by the school's own placement is now planned, with the placement listed as something to confirm. AP credit still blocks
- [x] A limit on transfer credit (`credit_source`) was read as a cap on every course in the plan, so three NC State minors lost most of gen ed; the planner now skips it and the audit counts only transfer courses (23 Dec 2026)
- [ ] `physics-bs` (NC State) has no 8-term plan because MA 141 needs MA 111 or a placement score, and the planner assumes MA 111; PY 201 is fall-only, so everything slips a year. 9 terms works. Asking students which math they start in would fix this and give every NC State STEM plan a better first year
- [ ] Program pages cite codes that are not in the catalog (ST 115/215/216/440..., PSY 201, ZO 160, MB 351, PCC 203); the planner skips and reports them
- [ ] GEP: 6 categories have no course tag (Intro Writing, Communication in the Major, Computer Literacy, World Language, Additional Breadth, GEP Elective); "two different prefixes" and lab rules are not expressible
- [ ] Degree total assumed 120 credits for NC State; real totals differ by program (program-stated totals override when parsed)
- [ ] Dev sign-in override (`DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL`) always signs into the first school; add a way to choose in dev
- [ ] Board hint says "in an earlier term" even when the requisite allows the same term (corequisites)
- [ ] Graduate-only (600+) NC State courses are dropped on load; decide if graduate planning is ever in scope
- [ ] Duke was not tried (bulletins.duke.edu did not respond from this machine)

## Third school: Duke (draft edition 4, dev database only)
Duke's undergraduate bulletin is a Coursedog catalog: JSON from the bulletin's own data service, not CourseLeaf pages (`platforms/coursedog.py`, same headers the public page sends, 1.2 s apart, cached in `spike/data/duke/raw`, gitignored). `python -m degreebuddy.tools.load_duke [--fetch]` builds the draft edition from that JSON: 7,469 courses (units: a standard course is 1.0, a degree 34; curriculum tags as `duke.curriculum`), 157 program pages (72 majors, 63 minors, 21 certificates, 1 other) plus the Trinity curriculum page. Rules for all 158 documents were parsed by Sonnet subagents (35 high, 102 medium, 21 low confidence, all loaded as `needs_review`); `plan_sweep --school duke` plans 157 of 157. Config has the Duke blue theme and a monogram (no logo file yet).
Credit units: the planner now takes the free-elective size, light-load cap, "most per term" choices and unit name from the school's engine settings (`elective_credits`, `light_cap`, `max_credit_choices`, `unit_label`), so Duke reads "units"; UNC and NC State keep today's numbers (re-swept: same results apart from the usual 10 s timing noise).
- [ ] Human spot-check of the Duke parse, starting with the 21 low-confidence programs. Most programs say the elective lists live in "the degree audit system", so their elective pools are placeholder filters and the audit cannot verify them (same weakness as the NC State pages with no counts).
- [x] Course prerequisites: not in Coursedog's requisite fields (empty even per course) but printed inside the course descriptions ("Prerequisite: ..."). `requisite_text()` in `schools/duke/adapter.py` extracts that sentence (plus a following consent / standing note; "recommended" ones are skipped): 849 courses, 522 distinct texts, parsed by Sonnet subagents (all valid) and loaded. `plan_sweep --school duke` still plans 157 of 157.
- [ ] 350 of 1,737 prerequisite course references (82 distinct codes) are not in the current catalog: retired courses, or the same course with a different suffix (the text says "Mathematics 122", the catalog has MATH 122L; "Physics 264L" vs PHYSICS 264DL; "PSY 101" vs PSY 101CC). The planner skips and reports them (745 skipped items across 102 programs). Decide: add aliases where exactly one catalog course shares subject and number, or leave them. Also codes with a section suffix ("MATH 218D-1") cannot be held by the rules schema.
- [ ] LATER: add single-match aliases for those dangling prerequisite codes (when exactly one catalog course shares the subject and number, e.g. "Mathematics 122" -> MATH 122L). Leave ambiguous ones (MATH 218: 218D or 218L) alone. A guess about which course Duke meant, so mark them as aliases of kind "formerly" and review the list first.
- [ ] Only 157 of the 316 active undergraduate programs have a requirements page (72 of 122 majors); missing ones are mostly Interdepartmental and Earth & Ocean Sciences. Pratt engineering and other school-specific pages not checked.
- [ ] Course codes the rules schema still cannot hold: `ENGLISH 313A-1`, `CEE 315-20` (hyphen suffixes) and numeric ranges like `MUSIC 210-3`; the parse agents noted them and worked around them.
- [ ] Duke logo is in (the Duke D from Wikimedia Commons, marked public domain but trademarked, recolored white like UNC's); permission is the same open question as the other schools. Other screens in "units" not checked: audit panel wording, share view, print, ICS, advisor prompt, import (term caps).
- [ ] Duke student import: transcripts and degree audits were not tried (only UNC's audit has been tuned).

## Progress log
- Programs: 156 parsed by Sonnet subagents (8 per agent), all schema-valid, loaded as `needs_review`/`auto`; audit sanity check ran on all 201 with no crashes; backup of rules tables taken before load (scratchpad `rules_backup_before_load.sql`).

- [ ] Some UNC course titles carry a trailing attribute code scraped from the catalog (e.g. "AAAD 199 ... Studies, FC-GLOBAL"); strip in the adapter


## Requisites UX (done this stretch, follow-ups)
- Course page shows requisites as chips (all of / pick one / "or", grade and same-term labels, catalog sentence collapsed). Board warnings say what to do, with one-click "Add X to <earlier term>" / "Move X" and a "Why?" that opens the same block with each course's state.
- Later: show plan status (done / planned earlier) on the course page block itself when the course is in the plan; chips for other screens that still print requisites as plain text (audit panel, what-if, share view); check phone drag-and-drop with the longer warnings.


## Landing hero and nicknames
- Schools now have an optional `nickname` in the theme data (Tar Heels, Wolfpack, Blue Devils), shown on the hero school chips and as "Go <nickname>." Still to do: check each nickname and its use against the schools' brand and trademark rules (same open question as the logos); show it elsewhere (school switcher, share view) only if it feels natural.


## More schools (shortlist, researched)
Goal: enough schools to see the landing marquee (8+). Platform checked from each catalog's page source, robots.txt and sitemap fetched once (no crawling yet). CourseLeaf (same platform as `platforms/courseleaf.py`): Wake Forest, Georgia Tech, Florida, Penn State, Texas A&M, Notre Dame, WashU, Illinois, UT Austin, Northwestern, Georgetown, Rice, Brown, Cornell, Maryland, Wisconsin. Coursedog (same client as Duke): Emory. Not either: Clemson, Purdue, UVA (Acalog), Virginia Tech (custom).
First batch to build, in order: Wake Forest, Georgia Tech, Florida, Penn State, Texas A&M (then Notre Dame, WashU, Emory). Not yet checked: how well each school's requirement tables parse with the existing CourseLeaf code (needs a small spike per school), logo permission, nicknames.

Ivy League (research only, nothing built): CourseLeaf catalogs with sitemaps: Brown, Columbia, Cornell, Penn, Yale. Dartmouth runs a SmartCatalog IQ site (different product; page source shows no platform marker). Harvard and Princeton returned 403 to a plain page request, so they were not checked and not retried. Fit notes from general knowledge, not checked against the catalogs: Dartmouth is on quarters (its own term model), Brown has no general-education requirements, Columbia has a fixed Core, Penn and Cornell have several colleges with different rules.

## Requisite overrides (done)
Students can override a course's requisite warning on the board: confirm a condition (permission, approval), count an equivalent course (from the plan, or "my department accepted something else"), or dismiss, with a private note. Saved with the plan (local and account), applied by the engine in `validate_plan` (`requisite_overridden` info issue, Undo/Edit on the board), stripped from shared plans. Follow-ups: carry overrides through import and "copy shared plan"; the audit panel and auto-planner ignore overrides (a substitute does not count toward program requirements, by design for now); an advisor-facing view of overrides; the generated `lib/api-schema.d.ts` is stale (override types are written by hand in `lib/types.ts`).

## Plan page layout (done)
Top of the plan page slimmed: one toolbar (Auto-plan, Import, "Starts Fall 2026" settings popover, More menu with What if / Ask buddy / calendar / print / clear), units as a slim progress bar, one-line dismissible "saved in this browser" note, legend and an "AP / transfer credit" chip share a row (the chip is still a drop target), signed-in plan actions (New, Rename, History, Delete) moved into a menu, the progress column only appears once a program is tracked, and the term grid adapts to the width of its own column (2, 3 or 4 columns). Not yet checked: the signed-in plan bar on a phone, the print layout with the new header, a screen-reader pass on the new menus.

## Plan page: progress banner and academic-year board
- Degree progress is now a full-width banner (percent, labelled bar, requirement chips that open the audit at that section, Next up with "+", program tabs, Hide remembered per browser, collapsed by default on phones). The old side card and phone "View audit" button are gone.
- Board terms are grouped by academic year (summers become a third column).
- Not yet checked: tablet width and light mode on phone for the banner; screen-reader pass on the tabs and chips; chip-to-section scroll in the audit modal was only type-checked, not clicked through.

## Missing grades on requisites
- A taken course with no grade reads "In your plan, add your grade". "I got a C or better in X" is remembered on X itself (`grade_floor`, local and account plans, stripped from shared plans), so it counts for every course that needs it. A higher minimum (B) asks again. A grade entered by the student always wins. No grade picker on purpose.
- The overridden note is now one "Covered by you" line, details collapsed.
- Open: the degree audit ignores `grade_floor`; carry it through import and copying a shared plan.

## Your decisions panel
- More menu → "Your decisions (n)" lists every override, dismissal and grade confirmation, with Edit (jumps to the course and opens its editor) and Undo; "Covered by you" has an "All my decisions" link. Not yet checked: screen reader pass, dark mode, signed-in plans.

## Catalog years
- Done: entering-class rules evaluate (engine reads "fall 2025 or later", "before 2024-2025", ...). The app follows the catalog year of the plan's entry term (Spring belongs to the year before), nearest year if missing, with a "Catalog year" override in plan settings (saved per school in this browser) and a "<year> catalog" label when more than one exists. `/schools` lists every edition (oldest first; newest is the default). A course missing from the chosen catalog warns "X is not in the 2023-24 catalog".
- UNC 2023-24 (edition 7), 2024-25 (edition 6) and 2025-26 (edition 5) are loaded as drafts: 9,680 / 9,795 / 10,212 courses, 187 / 197 / 198 programs, all with rules (every distinct requisite text and program page that differed from an already-parsed one was parsed by Sonnet subagents; unchanged ones came from the parse cache). Checked in the browser: entry 2023 uses edition 7, 2024 edition 6, 2026 edition 1.
- **Next session: load NC State and Duke previous years** (UNC's 2023-24, 2024-25 and 2025-26 are done; the two schools have only 2026-27). For each school: (1) check that the catalog/bulletin archives exist in HTML and what their robots.txt allows (earlier probe: NC State's archive page listed only 2026-27, Duke's bulletin archive did not answer; do not crawl disallowed paths without the owner's confirmation); (2) add an archive adapter and a `tools/load_<school>_archive.py` like `tools/load_unc_archive.py` (per-year label, cache dir, restore the school's own config after); (3) crawl, parse and load as draft editions; (4) parse changed rules via the offline subagent flow (`scratchpad/export_pending.py`-style export, validate, load; unchanged texts come from the parse cache); (5) spot-check the common majors as was done for UNC; (6) add tests for the adapter URL rewrite. The plan page already picks the edition by entry year once `/schools` lists more editions, so no frontend work is expected.
- Crawl note: UNC robots.txt disallows /archives/. The older years were fetched on the user's statement that the site owner confirmed permission (details not recorded; `tools/load_unc_archive.py` is the only place that exempts the prefix, 1.2 s apart, cached on disk under backend/data/http-cache). Worth getting the permission written down. NC State and Duke older years not loaded (archives unconfirmed).
- Spot-check done (CS, Biology, Psychology, Business, Economics, Political Science, Nursing, Chemistry, Sociology, Geography): core lists and grade minimums match the pages. Fixed by hand in the dev DB only (not in the parse cache, so re-running the loader or `load_programs` from cache will bring the old values back): Political Science 2025-26 credit total (27); Political Science 2024-25 and 2023-24 had the 400-level rule as an extra required course (now a constraint, as in 2026-27); Geography 2025-26/2024-25/2023-24 electives now exclude the core courses; Geography 2023-24 total was 120, now 30. Not checked: the other ~190 programs per year; Philosophy (all years) lists only 13% of its page's codes.
- Quality: the older-year program rules are all `needs_review` and many are medium/low confidence (agents' ambiguity notes are in each rule); rules that cannot be expressed (department counts, last-two-digit patterns) became constraints/conditions. Spot-check before publishing. Frontend asks for the default (newest) edition once before the plan's entry year is read, so there is one wasted request on load.
- Open: account plans store `edition_id`, so a signed-in plan keeps the year it was saved with; override is not synced to the account yet. Courses renamed between years show only the missing-course warning (no "renamed to" hint).

## Buddy rebuild (plan: ~/.claude-byo/plans/please-read-outstanding-md-and-radiant-volcano.md)
Decisions: edits are proposal cards the student applies (with Undo); sign-in stays required; chat is remembered per plan.
- [x] 1. Backend: agent loop + tools + SSE (`backend/degreebuddy/advisor/`, `POST /advisor/stream`, `POST /advisor/turn/{id}/state`), tested with a scripted fake model. The old `/advisor/chat` and the modal `AdvisorPanel` are removed.
- [x] 2. Panel: docked non-modal panel (desktop column beside the plan, mobile bottom sheet), DegreeBuddy mark as avatar and on the launcher, route-drawing loader with live status text, streaming text with caret, markdown with course links, composer (Enter sends), stop, retry, new conversation, starters that follow the plan.
- [x] 3. Cards: proposal (Apply / Dismiss / Undo, progress before and after, remaining warnings), course cards (readiness, what each counts for, Add with term picker), progress, term, quick replies. Apply goes through `usePlan` as one batch; Undo restores the snapshot (only until reload).
- [x] 4. Live view: the page's plan is re-sent while a turn runs (debounced) and tools read the latest; each message carries a "since your last message" note of edits made on the page; chat saved per plan in localStorage (`degreebuddy.buddy.<school>.<planId|local>`).
- [ ] 4b. Save the chat in the account plan data too (new optional `buddy` field on `PlanData`/`CourseData`, size-capped, stripped from shared plans in `api/share_routes.py`) so it follows the student across browsers. Not done: browser storage only for now.
- [~] 5. Harness: eval scenarios and checks are written (`advisor/evals/`: 10 scenarios, `python -m degreebuddy.advisor.evals.run --edition <id>` needs ANTHROPIC_API_KEY and costs tokens; invariant checks are unit tested). NOT YET RUN against a real model: run it, read the answers, and tune `advisor/prompt.py` and tool descriptions. Also still to do: history trimming by tokens, measure cost per turn from the logged usage and revisit the 30/hour limit, an eval for the "since your last message" note, undo that survives reload.
- Not verified with a real model: the loop, tools and UI were exercised with a scripted stand-in (tests and a dev-only fake model in the scratchpad) and the tools against the real UNC catalog. Prompt quality, recommendation quality and latency are unknown until a key is set.

## Hosting (DEPLOY.md: Supabase + Railway + Vercel)
- Written and unit-tested (mailer) but NOT run end to end: nothing has been deployed, the Docker image builds and imports but was not run against a database, and no data was moved to Supabase. Run DEPLOY.md top to bottom and fix whatever breaks.
- Unverified: Next `/api` rewrite with Buddy's streaming and long turns (option B); prefer a custom domain (option A).
- Publishing: only editions 1, 3, 4 should be published; older UNC years stay drafts until spot-checked.
- Single replica only (in-memory plan state, rate limits, catalog cache). Moving to more replicas needs shared state.

- **Graduate cutoff and graduate catalogs.** `graduate_from` (UNC 700, Duke 700, NC State 600) drives the catalog's Level buttons; it reaches production with `python -m degreebuddy.tools.sync_schools`. The NC State and Duke catalogs we ingest are undergraduate-focused (NC State has 1 course numbered 600+, Duke 99 numbered 700+ against UNC's 3,774), so their Graduate button looks nearly empty until graduate catalogs are added.

### Catalog review dashboard (23 Dec 2026)
- `/admin` shows a program's or course's stored rules beside the school's catalog page, with approve, flag (with a note) and undo. It opens only for addresses in `DEGREEBUDDY_ADMIN_EMAILS`.
- Approving a program lifts its "not checked" label for students. A flag is a to-do for us: it does **not** hide the program or change what students see.
- Fixing a flagged rule still means correcting the parser output; the dashboard cannot edit rules.
- Courses the catalog lists without any requisites are not in the queue. Duke has no page per course, so its courses are compared with the saved catalog text.
