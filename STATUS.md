# DegreeBuddy: status

Last updated 23 Dec 2026 (`main` includes the stricter audit, the planner fix for empty NC State plans, the static landing page with its four-part features stage, Phases 0 to 3, registration sessions, the quality-of-life pass, plan-page speed and the multi-select catalog filters; all live). Strategy and phases: `ROADMAP.md`. Running to-do list: `OUTSTANDING.md` (grouped by roadmap phase). Hosting: `DEPLOY.md`.
The site is live (degreebuddy.com on Vercel, api.degreebuddy.com on Railway, Supabase Postgres). UNC and NC State offering history is loaded in production; Duke has none yet.

## 1. What exists

- **Three schools loaded as drafts in the hosted database:** UNC (edition 1, 205 programs, rules for 201; plus 2023-24 to 2025-26 as editions 7, 6, 5), NC State (edition 3, 413 programs, all with rules: 48 high, 305 medium, 59 low confidence) and Duke (edition 4, 157 programs, all with rules). See the Duke section below and `OUTSTANDING.md`.
- **Layers:** school adapter -> edition-versioned catalog (Postgres or SQLite via SQLAlchemy 2.0 and Alembic) -> rules engine -> CP-SAT planner -> FastAPI -> Next.js.
- **Separation:** shared code lives in `backend/degreebuddy/core/`, `engine/`, `planner/`, `api/`. Platform code is in `platforms/`, school code in `schools/<school>/`. `tests/test_separation.py` fails if shared code names a school. A school is plain data in `schools/<school>/config.py` (`SchoolConfig`): calendar engine settings, attribute namespaces, `filter_attributes`, `attribute_labels` (plain-language Gen Ed names), `theme` (accent, deep, on_accent, tint, short_name, monogram, logo, logo_kind) and email domains. `get_or_create_school` copies this into `School.config`; after editing a config, re-run it against the dev DB (see section 4).
- **Rule language v3.1** (`core/rules.py`): one tree for requisites and requirements (`all_of`, `any_of`, `n_of`, `course`, `select`, `condition`; sections with tracks, `when`/`exempt_if`, double-count rules).
- **Engine:** three-valued evaluation. `concurrent_only` corequisites are satisfied by the same or an earlier term (flagged for your confirmation, see `OUTSTANDING.md`).
- **Planner:** schedules a plan that satisfies prerequisites. If a program is infeasible even with extra terms and summers, it re-solves with every requirement optional, keeps as many as can be met together, and reports the rest as skipped. A part of a selection that no catalog course matches (a renamed subject code) is skipped on its own, not the whole requirement. The plan message is written from the real audit, so an open or skipped requirement is never described as satisfied. Sweep tool: `python -m degreebuddy.tools.plan_sweep --school ncsu|unc`. Since 23 Dec 2026 it also checks what a student can really follow (see `OUTSTANDING.md`, "New-student test"). Last full sweeps with offering history on (22 Dec 2026): NC State 412/412 valid, UNC 197 fine of 200 (`mathematics-minor` passed when re-run, `romance-languages-major-ba-hispanic-literatures-cultures` is infeasible as before, `real-estate-minor` is slow). The solver is non-deterministic, so rerun suspicious programs. Plan quality is measured with `plan_sweep --quality [--sample N]` (`planner/quality.py`); NC State quality numbers are uninformative because its programs name most courses.
- **Offering history:** `offerings/` (labels, storage), readers for UNC (`schools/unc/history.py`) and NC State (`schools/ncsu/history.py`) run by `tools/read_history.py`, loaded with `tools/load_offerings.py`. Labels show on course pages and cards; Auto-plan avoids no-record courses and keeps seasonal courses in season.
- **Swap engine** (`planner/swap.py`): `find_swaps` proposes replacements from the pools and "one of" groups a course counted toward, each re-audited; `flexibility` labels a term's courses Critical, Watch or Flexible. API: `POST /editions/{id}/plan/swaps` and `/plan/flexibility`. UI: lifebuoy button on planned courses and a Backups button per term on the plan page.
- **Registration day** (`/register`, `api/registration_routes.py`, `planner/registration.py`): sessions saved server-side by token (no account needed), classes in the order to register with a reason for each, Got it / It's full, checked replacements, an all-set summary. No seat data.
- **Welcome page:** choosing a school opens `/plan`; a first visit shows a full-page welcome (start term, programs, then import courses or Auto-plan). Import opens on top of it and offers to plan the rest.
- **Accounts and sharing:** email-link sign-in, cookie + CSRF, saved plans with optimistic concurrency and history, read-only share links, print/PDF.
- **Frontend (`frontend/`, Next 15, React 19, Tailwind 4, TanStack Query, dnd-kit, Radix Select):**
  - School-first identity: the page takes the school's colors, logo and short name from its theme; "by DegreeBuddy" is a small credit; footer says the tool is independent. Fonts: Zilla Slab (headings) and Public Sans.
  - Pages: home with school choice (`/`), plan board (`/plan`), catalog with search, level (per-school graduate cutoff), and multi-select Department and Counts toward filters kept in the address, programs grouped by degree with concentrations, program detail with requirement overview and sample plan, course page with add-to-plan, sign-in, account, share view.
  - Custom controls in `components/controls.tsx` (no native selects or checkboxes).

- **Landing page data:** `tools/landing_snapshot.py` checks each school's hand-built sample plan (`schools/*/sample.py`) and writes `frontend/lib/landing.json`; the page is static and needs no API call.

## 2. Verified state at the last commit

- 292 backend tests pass (`cd backend && python -m pytest -q`).
- `tsc --noEmit`, `eslint app components lib` and the production `npm run build` pass.
- Screenshots at 1440 and 390 px (real phone emulation) showed no horizontal overflow for the pages touched.
- Known flake: nutrition-sciences applied-nutrition concentration fails planner verification about 40% of the time (the engine's greedy overlap allocation). German education concentration skips 30 requirements and takes about 10 s.

## 2b. Added this session

`/advisor/status` and `/advisor/chat` (signed-in only, 30 questions/hour/user, summary built client-side, no name or email sent). Second dev servers: `NEXT_DIST_DIR=.next-dev2 NEXT_PUBLIC_API_URL=http://localhost:8001 npx next dev -p 3001` beside an API on 8001 (set `DEGREEBUDDY_CORS_ORIGINS` and `DEGREEBUDDY_APP_ORIGIN` to port 3001). Python package is `degreebuddy` (run uvicorn with `degreebuddy.api.app:create_app`); the DB name and user in the dev Postgres are still `pathfinder`. Backup of the dev DB before the rename: scratchpad `pathfinder_backup.sql` (not durable).

## 3. What is next

`ROADMAP.md` sets the order: Phase 1 make plans trustworthy (done), Phase 2 school packs (done in code; run `sync_schools` after deploy), Phase 3 offering history (done, loaded for UNC and NC State; Duke has no reader), Phase 4 Registration Day (swap engine and backup labels built; registration sessions and phone screens next), with a working pilot at UNC and NC State targeted for early March 2027. The to-do items for each phase are in `OUTSTANDING.md`.

### Gap between this app and the roadmap (22 Dec 2026)
- **Trust (Phase 1, done on the backend):** capped courses beyond the limit are reported as earning no credit (`no_credit`, decided across all tracked programs) and left out of the degree total; Auto-plan models caps and re-solves if the audit still finds one. Verified on 769 real programs with `plan_sweep`. Still open: caps that exist only as text in the parsed rules (29 in UNC) and the decision on what "earns no credit" should mean for ordinary courses that share a tag (see `OUTSTANDING.md`, Phase 1).
- **School packs:** `SchoolConfig` already holds theme, vocabulary, calendar and credit settings. Missing: portal and cart names, registration windows, published equivalents (with source and certainty), test-credit and sharing rules, `supports` flags, a `CourseSource` for sections and seats. The frontend still names schools in `app/page.tsx` and `lib/plan.ts`.
- **Offering history:** built for UNC and NC State; seats are parsed but not stored (permission for seat counts is unconfirmed). Duke needs a reader.
- **Registration Day:** swaps, "what if I don't get in" and registration sessions with the `/register` page exist (live). Missing: seat readings and alerts, precomputed swaps, a real run with students.
- **First minute:** import is built (UNC audit PDF tuned); AP search is a course lookup, not exam and score fields.

## 4. Running locally

- API (from `backend/`), uses the hosted Supabase database:
  `DATABASE_URL=<supabase url> DEGREEBUDDY_ALLOW_DRAFT=1 DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL=1 DEGREEBUDDY_COOKIE_SECURE=0 DEGREEBUDDY_APP_ORIGIN=http://localhost:3000 PYTHONPATH=. python3 -m uvicorn --factory degreebuddy.api.app:create_app --port 8000`
- The API's `CatalogCache` rebuilds a view older than 10 minutes in the background while the old one keeps being served, so newly loaded offering history appears on its own and nobody waits; concurrent first requests share one build (about 1 s locally, more on a small server). Restart the API after changing rules, the planner or the engine. School config (theme, labels) is read from the DB each request, so refreshing it needs no restart.
- Refresh school configs in the DB after editing `schools/*/config.py`: call `get_or_create_school(session, cfg)` for each `all_schools()` (from `degreebuddy.ingest.crawl`, `degreebuddy.schools`) and commit.
- `./dev.sh` starts the API and the site together; it needs `DATABASE_URL` in the root `.env` (see `DEPLOY.md`). Frontend alone: `cd frontend && npm run dev` (port 3000). To test a production build without disturbing the dev server's `.next`, build a copy of the folder with a symlinked `node_modules`.
- Tests: `python -m pytest -q` from `backend/` (SQLite). Set `TEST_DATABASE_URL` for Postgres.
- Crawling obeys robots.txt (1.2 s between requests). Raw crawl and parse data are in `spike/data/` (gitignored, local only). The database is hosted on Supabase (the old local Docker Postgres was removed; a final dump is in `~/DegreeBuddy-local-db-backup/`, outside the repo).

## 5. Data caveats

- Parsed rules are consistent and schema-valid but not human-verified. Publishing needs a spot-check first.
- Logos are Wikimedia Commons SVGs used with the owner handling permission; revisit before a public launch.
- Ask the schools' catalog teams about bulk access before production.


## Course import (drop a file, review, add)
- UI: `components/ImportDialog.tsx`. Drop or choose up to 5 files (or "paste text instead", sent as a text file), then a review table: include checkbox, matched course, term, status, grade, flags; fix an unmatched code inline; bulk select; courses with no term go to a chosen default; terms before the plan starts go to "Before college".
- API: `POST /editions/{id}/import` (`api/import_routes.py`), multipart `files`, works signed out, 30 files-requests per hour per IP (`DEGREEBUDDY_IMPORT_PER_HOUR`), 10 MB per file. Files are read in memory and never stored or logged. Returns rows already matched to the catalog (aliases and a trailing-letter fallback), so the client needs no per-course lookups.
- Parser: `degreebuddy/importer/` (`extract.py` bytes -> lines/tables for PDF via pdfplumber, xlsx via openpyxl, docx via python-docx, csv/tsv, text with utf-8/utf-16/cp1252; `parse.py` finds terms (Fall 2026, FA26, 2026 Fall, 202508), codes, grades, credits, status words). Spreadsheets: header row detection (course, subject+number, term, year, grade, credits, status), a term per sheet, or four-year grids with terms as columns.
- Evidence rules: a grade or term means "taken or planned". Rows only mentioned under "still needed" headings, as "one of several" options, or with no grade or term in a file that has them elsewhere start unchecked. Failed and withdrawn rows start unchecked. One row per course (completed beats planned).
- Real-file tuning: the UNC "Tar Heel Tracker" audit PDF parses (two-column pages are read left then right; requirement text is flagged, not imported; exam credit (BE/PL/EX/CE) and transfer go to "Before college"). When the courses start earlier than the plan's first term, the dialog offers "Start my plan in <term>" and re-places the courses.
- Limits: scanned PDFs and images (no OCR), legacy .xls/.doc; subject abbreviations that differ from the catalog's are not mapped.
- Tests: `tests/test_importer.py` generates its sample files (reportlab, openpyxl, python-docx). New dependencies: pdfplumber, openpyxl, python-docx, python-multipart (reportlab for tests).

## Duke (third school, draft)
See OUTSTANDING.md, "Third school: Duke". Data comes from the bulletin's Coursedog JSON through `platforms/coursedog.py` and `tools/load_duke.py`; adapter and config in `schools/duke/`; tests in `tests/test_duke_adapter.py` (made-up data).
