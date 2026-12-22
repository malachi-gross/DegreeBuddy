# Outstanding work (running list)

Add items as we find them; delete or move to "Done" when finished. Quick, related fixes are done in place and not listed.
Longer background lives in `STATUS.md`.

## Next session (start here)
Done in the DegreeBuddy session: rename (package, env vars with fallbacks, CSRF header, localStorage migration), audit modal and share dialog restyle, quick add-to-plan on catalog cards and sample-plan rows, sample plan as term grid, calendar (.ics) export, course import (paste transcript), AI advisor panel + `/advisor` API (needs `ANTHROPIC_API_KEY`; untested against the live API, covered by unit tests with a fake client), dark mode (tokens in `globals.css`, header toggle, `data-theme` set before first paint), planner preferences (`max_credits`, `light_seasons`), "What if I switch" comparison (`components/WhatIf.tsx`), header avatar chip and favicon, plan toolbar in two rows.
Brand and landing (this session, chosen from mockups): logo is the waypoint D (`WaypointD` in `components/Brand.tsx`), wordmark reads `[D]egreeBuddy`; favicon `app/icon.svg`; share image `app/opengraph-image.tsx`; school header is school logo | divider | wordmark on the school color (no school name or subtitle); landing page is a centered hero with a themed product picture, the school grid (big colored header cards, search box past 6 schools, scales to 10+), and a trust line. UNC text on the accent is now white (3:1, the large-text bar; the theme test uses 3.0). The header shows nothing until the school loads (no flash). Mockups live in the artifact "DegreeBuddy brand mockups".
Course import is now drop-and-review (see STATUS.md, "Course import"): spreadsheets, degree-audit and transcript PDFs, Word, CSV and text, parsed on the server in memory, reviewed in a table before anything is added.
Still to do, in order:
0. Tune the import against REAL files: the UNC degree audit PDF is done. Still wanted: NC State audit, a transcript and a spreadsheet. Collect a redacted degree-audit PDF, transcript and spreadsheet from UNC and NC State (and each new school) into `samples/import/` (not committed) and add the layouts that fail as tests. Not supported yet: scanned PDFs and images (no OCR), legacy .xls/.doc.
1. Live test of the advisor with a real key.
2. Not covered by the QA sweep: signed-in flows in NC State, drag-and-drop on a phone, print preview in dark mode, the share view page (`/s/<token>`) in dark. The new landing page and header have not been checked at 768 px or in dark at 390; `npm run build` has not been re-run since the redesign.
3. Run the planner tests with a Python that has `ortools` (the anaconda python skips them silently: use the venv in the scratchpad or `pip install ortools`).
4. Theme sync: a school's theme is a snapshot stored in the database (`school.config`), so editing `schools/*/config.py` does nothing until the DB is updated (I did it by hand for the UNC white text). Add a small command that refreshes the snapshot from the config.
5. School nickname in the theme data (e.g. "Tar Heel"), if the landing headline should use it; today it uses the short name.
6. Landing grid with real data for each new school (majors count, logo) as they are added; the mockup's other eight schools were placeholders.
7. Dev note: after editing components, Next's dev server (Turbopack) can serve stale HTML and cause a hydration error that drops `data-theme`; restarting `npm run dev` clears it. Not a production issue.

## UI
Identity direction chosen: school-first (the school's color, name and monogram carry the page; "by DegreeBuddy" is a small credit). See `UI_REVIEW.md` for the review and the mockups' rationale.
- [x] Phase 1-3 done: school theme as config data (accent, deep, on_accent, tint, short_name, monogram; contrast-tested), Zilla Slab + Public Sans, custom Select/Checkbox/Radio (Radix Select), new button hierarchy, flat 2px-ink look, school-colored header, one dismissible preview strip, independence disclaimer footer, phone header fixed
- [x] Phase 4, page rework. DONE: plan board (compact rows, folded free electives, icon status menu, legend, consistent dialogs). DONE: catalog filters (level, requirement it counts toward) with plain-language Gen Ed labels from school config. DONE: programs grouped by degree with concentrations, program detail header and requirement list. DONE: quick add-to-plan, sample plan as a term grid, audit modal and share dialog polish, home page
- [x] Program color palette on the board: school accent, then fixed colors; legend shows them
- [ ] Name: "DegreeBuddy" not checked for existing products or trademarks
- [ ] School logos (Wikimedia Commons SVGs: UNC interlocking NC (recolored white), NC State block S) are in use; you are handling permission. Revisit before any public launch
- [x] Home page and header checked at 390 and 1440, light and dark (768 still to check)
- [x] Tag legend on the plan board
- [x] Header polish: accent gradient, avatar chip for the signed-in user, school logo | divider | DegreeBuddy wordmark
- [x] Dark mode (CSS tokens)
- [x] Catalog department filter (new `/editions/{id}/subjects`)
- [x] Catalog filters: level and requirement-it-counts-toward (done); credit-count filter still missing
- [x] Pill buttons converted to `Button` (icon-only close buttons, tabs and toggle tiles intentionally left)
- [x] Add-to-plan from program sample-plan rows and catalog cards
- [ ] Re-check every page at 390 / 768 / 1440 after each UI change (use real device emulation, not plain `--window-size`)

## Data / product
- [x] Program rules for the 160 programs with none: 156 parsed and loaded as drafts (201 of 205 programs now have rules). Remaining 4: coaching-education-minor and sexuality-studies-minor (catalog pages say paused, no requirements), doctor-of-dental-surgery-dds, pharmd (professional degrees)
- [x] `has_rules` in `/editions/{id}/programs` now means "rules row exists, not rejected, has sections" (done; takes effect on API restart)
- [ ] Human spot-check of parsed rules before publishing. Start with `spike/data/unc/parsed/programs_review.md` (sorted lowest confidence first; the 11 `auto` programs are unverified too) (`spike/data/unc/eval/spot_check.md`, scratchpad sample)
- [ ] ~107 dangling course references not checked; 7 docs parsed under rule language v2 need a v3.1 re-run; 5 programs have `kind` NULL
- [ ] Ask unccatalog@unc.edu about bulk access before production
- [ ] API `CatalogCache` is never invalidated; the API must be restarted after loading rules (add invalidation or a reload endpoint)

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
- [ ] No deploy setup (hosting, environments, secrets, CI)
- [ ] 4 programs still without rules (see Data / product)

## Brand and launch
- [ ] Name: "DegreeBuddy" not checked for existing products or trademarks (degreebuddy.com is bought)
- [ ] Point degreebuddy.com at the deployment; set `NEXT_PUBLIC_SITE_URL` (used for the share image's absolute URL)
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
- The 8+ school marquee on the landing hero is built but not seen with real data (only 3 schools exist); check it when a fourth to eighth school is added, along with the Search schools box and the card grid.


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
