# Pathfinder revamp: status, offline rule parsing, and what's left

Nothing here is committed or published. Everything parsed sits in the **draft** catalog edition.

## 1. Architecture (what exists)

- **Layers:** school adapter -> normalized, edition-versioned catalog (Postgres or SQLite via SQLAlchemy 2.0 and Alembic) -> rules engine -> FastAPI -> Next.js.
- **Separation:** shared code in `backend/pathfinder/core/`, platform code in `platforms/courseleaf.py`, UNC-only code in `schools/unc/`. A test (`tests/test_separation.py`) fails if shared code names a school.
- **Rule language v3.1** (`core/rules.py`): one tree for requisites and requirements. Node types are `all_of`, `any_of`, `n_of`, `course`, `select`, `condition`. Sections support tracks, `when`/`exempt_if` and double-count rules.
- **Engine** (`backend/pathfinder/engine/`): three-valued evaluation. Unmatchable pools give UNKNOWN. The CP-SAT planner proposes a plan and the engine verifies it.
- **Accounts:** email-link sign-in, httpOnly cookie, CSRF header, saved plans with optimistic concurrency and 20-save history, rate limits.
- **Frontend:** `frontend-v2/` (Next.js 15, React 19, Tailwind 4, TanStack Query, dnd-kit). It has a semester board, degree audit, auto-planner (summer terms and non-fall starts), accounts and plan history.

## 2. Offline rule parsing (this session's job)

No API key was used. Sonnet subagents parsed the text, and the output was validated against the pydantic schema and loaded through the normal rules stage.

| | Result |
|---|---|
| Distinct requisite texts parsed | 1,984 (all valid, none retried) |
| Courses with rules | 2,886 |
| Course confidence | 2,457 high/auto, 35 high/needs_review, 379 medium, 15 low |
| Programs parsed | 41 (all valid), status `needs_review` |
| Program confidence (45 rows incl. 4 earlier) | 44 medium, 1 high |
| Review queue | 160 blocking (programs with no rules yet), 718 warnings |

Warnings are mostly ambiguities, plus references to codes not in the catalog (about 120 distinct codes). Many of those are retired courses, honors variants or cross-lists. About 107 refs were not checked to see whether they are parse mistakes.

**Engine bug found and fixed:** a `select` with `min_credits: 0` (an optional "0-9 credits" pool) crashed the audit with a divide-by-`None` error. It now counts as trivially met (`engine/evaluate.py`, regression test in `tests/test_engine.py`).

**Program audit against each program's own sample plan:** most land 60-100%. Low scores come from sample plans that list generic rows instead of specific courses. Dental hygiene shows 0% because its sample plan has only DHYG courses. The parse itself looks right.

**Caveat:** these results show the parses are consistent and valid. They don't show they are correct. A human spot check is needed before publishing.

### Code added
- `backend/pathfinder/ingest/offline.py`: `export_requisites`, `validate_results`, `TextKeyedParser`, `load_requisites`, `load_programs`.
- `backend/pathfinder/ingest/rules_stage.py`: `parse_rules(..., courses=True, programs=True)` flags.
- `backend/pathfinder/tests/test_offline.py`. Full suite: 111 passed on SQLite and on Postgres.

## 3. Where the data is saved

- **The loaded rules (the real copy):** the dev Postgres in Docker (container `backend-db-1`, named volume `pgdata`).
  - Tables: `requisite_rule` (2,886 rows) and `program_rule` (45 rows) in the draft edition (id 1). The parse cache table (`parse_cache`) also holds the outputs.
  - It survives container restarts. It is lost if the volume is removed (for example `docker compose down -v`).
  - It is local only. There is no backup.
- **The raw subagent result files** are in the session scratchpad, which a reboot or cleanup can clear:
  - 1,984 course results in 40 files: `/private/tmp/claude-501/s/455641207825/scratchpad/rp/out/result_000.json` to `result_039.json`
  - 41 program results: `/private/tmp/claude-501/s/455641207825/scratchpad/rp/prog_out/<slug>.json`
  - Inputs, prompts and helper scripts (`check.py`, `progcheck.py`) are under `/private/tmp/claude-501/s/455641207825/scratchpad/rp/`
  - Spot-check sample (14 courses, 6 programs): `/private/tmp/claude-501/s/455641207825/scratchpad/rp/spot_check_sample.md`
- **Not yet durable:** copy those into the repo (for example `spike/data/unc/parsed/`) if you want them kept outside Postgres and the scratchpad.

## 4. Remaining work

**Data and review**
- Your spot check: the new sample above, plus the earlier `spike/data/unc/eval/spot_check.md` (20 items).
- Check the ~107 dangling course references that weren't confirmed.
- ~160 programs still have no rules (the long tail). Not started, by your choice.
- 7 documents parsed only under rule language v2 need a v3.1 re-run.
- 5 programs have `kind` NULL.
- Nothing is approved or published. Publishing is blocked until blocking review items clear.
- Ask unccatalog@unc.edu about bulk or programmatic access before production.

**Product**
- AI advisor chat (needs an LLM key, saved for later).
- Production mailer for sign-in emails (dev currently allows any email).
- Share link, PDF/ICS export.
- Mobile and responsive check.
- Production `npm run build` (not run, to avoid disturbing the dev server).
- UNC Summer I/II split.
- A second school, to prove the adapter abstraction.

**Hygiene**
- Rotate keys in the old `.env` files.
- Retire the old `frontend/` and `backend/backend.py` (not touched, per your instruction).
- Commit: nothing is committed (untracked: `backend/pathfinder/`, `frontend-v2/`, `spike/`, and others).

## 5. Running locally

- Dev services (started this session, still running): API on :8000 (`uvicorn --factory pathfinder.api.app:create_app`) and `next dev` on :3000. The API needs `PATHFINDER_ALLOW_DRAFT=1` to serve the draft edition.
- Tests: `python -m pytest -q` from `backend/` (SQLite). Set `TEST_DATABASE_URL` to the `pathfinder_test` database for Postgres.
