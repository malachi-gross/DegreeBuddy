# DegreeBuddy: status

Last updated at commit `64e2ab0`. Running to-do list: `OUTSTANDING.md`. UI review and identity rationale: `UI_REVIEW.md`.
Everything parsed sits in **draft** catalog editions. Nothing is published or deployed.

## 1. What exists

- **Two schools, both fully loaded as drafts in the dev Postgres:** UNC (edition 1, 205 programs, rules for 201) and NC State (edition 3, 413 programs, all with rules: 48 high, 305 medium, 59 low confidence).
- **Layers:** school adapter -> edition-versioned catalog (Postgres or SQLite via SQLAlchemy 2.0 and Alembic) -> rules engine -> CP-SAT planner -> FastAPI -> Next.js.
- **Separation:** shared code lives in `backend/degreebuddy/core/`, `engine/`, `planner/`, `api/`. Platform code is in `platforms/`, school code in `schools/<school>/`. `tests/test_separation.py` fails if shared code names a school. A school is plain data in `schools/<school>/config.py` (`SchoolConfig`): calendar engine settings, attribute namespaces, `filter_attributes`, `attribute_labels` (plain-language Gen Ed names), `theme` (accent, deep, on_accent, tint, short_name, monogram, logo, logo_kind) and email domains. `get_or_create_school` copies this into `School.config`; after editing a config, re-run it against the dev DB (see section 4).
- **Rule language v3.1** (`core/rules.py`): one tree for requisites and requirements (`all_of`, `any_of`, `n_of`, `course`, `select`, `condition`; sections with tracks, `when`/`exempt_if`, double-count rules).
- **Engine:** three-valued evaluation. `concurrent_only` corequisites are satisfied by the same or an earlier term (flagged for your confirmation, see `OUTSTANDING.md`).
- **Planner:** schedules a plan that satisfies prerequisites. If a program is infeasible even with extra terms and summers, it drops the minimal set of conflicting requirements, reports them as skipped, and re-solves. Sweep tool: `python -m degreebuddy.tools.plan_sweep --school ncsu|unc`. Last full sweeps: NC State 412/412, UNC 200/200. The solver is non-deterministic, so rerun suspicious programs.
- **Accounts and sharing:** email-link sign-in, cookie + CSRF, saved plans with optimistic concurrency and history, read-only share links, print/PDF.
- **Frontend (`frontend-v2/`, Next 15, React 19, Tailwind 4, TanStack Query, dnd-kit, Radix Select):**
  - School-first identity: the page takes the school's colors, logo and short name from its theme; "by DegreeBuddy" is a small credit; footer says the tool is independent. Fonts: Zilla Slab (headings) and Public Sans.
  - Pages: home with school choice (`/`), plan board (`/plan`), catalog with level and requirement filters, programs grouped by degree with concentrations, program detail with requirement overview and sample plan, course page with add-to-plan, sign-in, account, share view.
  - Custom controls in `components/controls.tsx` (no native selects or checkboxes).

## 2. Verified state at the last commit

- 141 backend tests pass (`cd backend && python -m pytest -q`).
- `tsc --noEmit`, `eslint app components lib` and the production `npm run build` pass.
- Screenshots at 1440 and 390 px (real phone emulation) showed no horizontal overflow for the pages touched.
- Known flake: nutrition-sciences applied-nutrition concentration fails planner verification about 40% of the time (the engine's greedy overlap allocation). German education concentration skips 30 requirements and takes about 10 s.

## 2b. Added this session

`/advisor/status` and `/advisor/chat` (signed-in only, 30 questions/hour/user, summary built client-side, no name or email sent). Second dev servers: `NEXT_DIST_DIR=.next-dev2 NEXT_PUBLIC_API_URL=http://localhost:8001 npx next dev -p 3001` beside an API on 8001 (set `DEGREEBUDDY_CORS_ORIGINS` and `DEGREEBUDDY_APP_ORIGIN` to port 3001). Python package is `degreebuddy` (run uvicorn with `degreebuddy.api.app:create_app`); the DB name and user in the dev Postgres are still `pathfinder`. Backup of the dev DB before the rename: scratchpad `pathfinder_backup.sql` (not durable).

## 3. What is next

See `OUTSTANDING.md`, "Next session". In short: audit modal and share dialog polish, quick add-to-plan on catalog cards, sample plan as a term grid, then 768 px and dark mode checks. Bigger open items: human spot-check of parsed rules, major + concentration as one choice, planner preferences, deploy and publish gate.

## 4. Running locally

- API (from `backend/`), uses the dev Postgres container `backend-db-1`:
  `DATABASE_URL=postgresql://pathfinder:pathfinder-dev-only@localhost:5432/pathfinder DEGREEBUDDY_ALLOW_DRAFT=1 DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL=1 DEGREEBUDDY_COOKIE_SECURE=0 DEGREEBUDDY_APP_ORIGIN=http://localhost:3000 PYTHONPATH=. python3 -m uvicorn --factory degreebuddy.api.app:create_app --port 8000`
- The API's `CatalogCache` is never invalidated: restart it after loading rules or changing the planner/engine. School config (theme, labels) is read from the DB each request, so refreshing it needs no restart.
- Refresh school configs in the DB after editing `schools/*/config.py`: call `get_or_create_school(session, cfg)` for each `all_schools()` (from `degreebuddy.ingest.crawl`, `degreebuddy.schools`) and commit.
- Frontend: `cd frontend-v2 && npm run dev` (port 3000). To test a production build without disturbing the dev server's `.next`, build a copy of the folder with a symlinked `node_modules`.
- Tests: `python -m pytest -q` from `backend/` (SQLite). Set `TEST_DATABASE_URL` for Postgres.
- Crawling obeys robots.txt (1.2 s between requests). Raw crawl and parse data are in `spike/data/` (gitignored, local only). The dev Postgres volume `pgdata` is the only copy of loaded rules; there is no backup.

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
