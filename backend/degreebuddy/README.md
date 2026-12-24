# degreebuddy: catalog backend (v2)

Multi-school catalog ingestion + rules, built from the Phase 1 spike (`/spike`, kept as the research record).
The v1 backend (`backend.py`, `app/`) has been removed; it is in git history.

## Layout: shared vs school-specific
| package | knows about | rule |
|---|---|---|
| `core/` | canonical model, **rule language** (`rules.py`), polite fetcher, adapter contract | no school, no platform |
| `platforms/` | HTML of a catalog *platform* (CourseLeaf) | no school |
| `schools/<slug>/` | one university: adapter, config, vocabulary, namespaced attributes | the ONLY place a school may appear |
| `db/`, `ingest/`, `api/` | models, pipeline stages, HTTP | reach a school only through `schools.get_school()` |

`tests/test_separation.py` enforces this (no school imports, no school vocabulary in shared code).
Strategy and next phases: `../../ROADMAP.md`. `SchoolConfig` (`schools/base.py`) is the school pack: the roadmap extends it (portal names, registration windows, equivalents, credit and sharing rules, `supports` flags) rather than adding a second format.
**Adding a school** = a `SchoolConfig` + a small `SchoolAdapter` (see `tests/demo_school.py`, ~25 lines on CourseLeaf) + register it in `schools/__init__.py`.
Real example: `schools/ncsu/` (NC State; same CourseLeaf platform, different page layout, one-letter subjects, GEP gen-ed). Steps: `ingest.cli crawl <school>`, `load`, export program/requisite docs and parse them offline (`ingest/offline.py`), `load_programs` / `load_requisites`, then `python -m degreebuddy.tools.plan_sweep --school <slug>`. Adding it exposed every place that still assumed UNC (see OUTSTANDING.md).

## Pipeline (`python -m degreebuddy.ingest.cli <cmd> <school>`)
`init-db` → `crawl` (polite, snapshots raw HTML) → `load` (parse offline, upsert a DRAFT edition) → `rules` (LLM → validated rule trees, cached) →
`review` (queue of low-confidence / ambiguous / dangling items) → `diff` (vs previous edition) → `publish` (blocked while blocking items are open).

## Run
```
cd backend
python -m pytest degreebuddy/tests                  # 255 tests, SQLite, no network
TEST_DATABASE_URL=postgresql://... python -m pytest degreebuddy/tests   # same suite on real Postgres (recreates tables: use a throwaway database)
cp .env.example .env                               # set DATABASE_URL to your Supabase database
DATABASE_URL=... python -m alembic upgrade head
DATABASE_URL=... python -m degreebuddy.ingest.cli crawl unc      # ~8 min, 1 request/sec
DATABASE_URL=... python -m degreebuddy.ingest.cli load unc
ANTHROPIC_API_KEY=... python -m degreebuddy.ingest.cli rules unc  # requisites + programs
uvicorn degreebuddy.api.app:create_app --factory
```

## Terms, summers and entry terms
`core/terms.py` is a school-agnostic academic calendar. A school lists its terms as plain data in `SchoolConfig.engine["terms"]`
(name, calendar-year offset, optional, credit range). A student's cohort (`"2027-spring"`) picks the entry term; terms are numbered
from it through every term of the pattern, so optional terms (summer) never shift the numbering. `GET /editions/{id}/calendar` serves the sequence.

## Auto-planner (`degreebuddy/planner/`)
`POST /editions/{id}/plan/generate`. A CP-SAT model (OR-Tools) is compiled from the requirement trees and requisites and *proposes* a plan;
the rules engine then *verifies* it (audit + prerequisite check). Status `failed_verification` means the proposal was rejected and must not be shown as valid.
Caps and limits: a requirement's `max_courses` / `max_credits` and program-wide `limits` constraints are enforced by the audit (courses over a cap that nothing else uses are reported as `no_credit`, decided across all tracked programs by `audit_programs`) and modelled by the planner, which re-solves when the audit still finds such a course. `plan_sweep` fails if a plan breaks this.
Known limits: offering data exists only for schools with a history reader (UNC, NC State), and summer is not counted; courses without parsed requisites are scheduled but flagged "prerequisites not checked";
conditions only a person can confirm are assumed met and listed; pools defined by approval/free text or unlabeled attributes are not planned.
Requirements the planner cannot schedule (course not in the catalog, permission/placement only, or in conflict with the others) are left out, listed in `skipped`, and still show as unmet in the audit. The fewest possible are left out, and `message` names what is still open.
Repeatable courses (catalog text "may be repeated") can be taken in several terms and count once per term.
After loading or changing program rules, run `python -m degreebuddy.tools.plan_sweep`: it plans every program and exits 1 if any is infeasible, unverified, crashes or is slow.
Needs `ortools` (tests skip without it; the API answers 501).

## Accounts and saved plans (`auth/`, `api/account_routes.py`)
Sign-in is optional: signed-out students keep their plan in the browser. Signed-in students get server-saved plans.

- **Email link, no passwords.** `POST /auth/request-link` emails a link valid 15 minutes and usable once. The link opens a frontend page that POSTs the token to `/auth/verify`, so mail scanners that only open the link cannot spend it. Only SHA-256 hashes of tokens are stored.
- **Allowed domains are school config** (`SchoolConfig.email_domains`; UNC: `unc.edu` and its subdomains). Shared code never names a school.
- **Sessions:** random token in an `httpOnly`, `SameSite=Lax` cookie (`pf_session`, 30 days, Secure unless `DEGREEBUDDY_COOKIE_SECURE=0`); revocable, with sign-out-everywhere. State-changing calls need the header `X-DegreeBuddy-CSRF: 1`. CORS allows credentials only from `DEGREEBUDDY_CORS_ORIGINS` (keep it equal to `DEGREEBUDDY_APP_ORIGIN`, which is where sign-in links point).
- **Rate limits:** 5 links per email and 20 per IP per hour (counted from `login_token` rows). IPs are stored only as keyed hashes.
- **Plans:** up to 20 per user, last 20 saves kept as history with restore. Updates carry `base_version`; a stale one gets 409 with the current version. Someone else's plan is a 404. `DELETE /me` removes the account and everything under it.
- `GET /auth/session` is the always-200 probe the frontend uses to learn who is signed in.
- **Mail:** `ConsoleMailer` (dev) prints the link to the server log. **Production needs a real mailer** (implement the `Mailer` protocol in `auth/mailer.py`) and the app and API served same-site, because the cookie is `SameSite=Lax`.
- **Dev only:** `DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL=1` skips the domain allowlist. Never set it in production.
- Migration `0002` adds `app_user`, `login_token`, `auth_session`, `plan`, `plan_version`.

## Offering history (`offerings/`)

`offerings.compute_pattern` turns the terms a course ran into a label (every term, fall, spring, sometimes, rare, new, no recent record, or none when a season has no coverage). Sections live in `term` / `section` / `seat_reading` tables, loaded with `python -m degreebuddy.tools.load_offerings` or a `CourseSource`. The planner reads the labels through `CatalogView.offerings` (see `planner/generate.py`, `_no_record` and `_slot_blocked`); `PlanOptions.use_offerings=False` ignores them. Wording stays "ran in", never "will run".

## Swap engine (`planner/swap.py`)

`find_swaps(cat, student, programs, code, term_key=None)` proposes replacements for a planned course. Candidates come from the select pools and "one of" groups (`any_of`, `n_of`) the dropped course counted toward. They are ranked first (history label, same subject, level and credit closeness), then each is checked in the dropped course's term until `limit` are found: the audit must not get worse for any program or section, `validate_plan` must show no new errors, and the offering history (and announced terms) must not rule it out. Certainty is "sure" or "check" (with the reasons). Blocked candidates (capped at 10) carry their reasons. `flexibility(cat, student, programs, term)` labels each planned course of a term by what taking it later costs: Critical (graduation slips), Watch (other courses move) or Flexible (neither, or nothing needs it).

Every result also carries `wait` (`planner/wait.py`), however costly: the later term, the other courses that move, and graduation before and after. History (or a published schedule), the credit limit and requisites all have to hold. It tries up to four later terms and may bring one course forward out of a full term, then keeps the cheapest result. Summers are used only when a published schedule lists the course. A plan short of the degree's credits is measured against eight regular terms (`graduation.assumed`). The server does not know which terms free-elective placeholders sit in, so `applyWait` in `frontend/lib/plan.ts` moves whole blocks when a term would go over its limit. API: `POST /editions/{id}/plan/swaps` and `/plan/flexibility` (bounded by `DEGREEBUDDY_MAX_SWAPS`).

## Plan quality (`planner/quality.py`)

`plan_quality` measures a generated plan: credits and excess, pool picks, upper-level and lone-subject pool picks, back-loading, unused courses, load spread, difficulty peak. `python -m degreebuddy.tools.plan_sweep --school X --quality [--sample N]` prints the means (`--sample` picks the same N programs every run, for comparing planner changes).
