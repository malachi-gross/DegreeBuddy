# Hosting DegreeBuddy: Supabase + Railway + Vercel

| Piece | Where | Why |
|---|---|---|
| Database | Supabase (Postgres) | catalog + accounts + saved plans |
| Python API | Railway (Docker, `backend/`) | needs an always-on server (planner, Buddy streaming, in-memory state) |
| Website | Vercel (`frontend-v2/`) | Next.js |
| Email | Resend | sign-in links |

## Local vs hosted (the switch)

`./dev.sh` runs the API (:8000) and site (:3000) on your machine. It reads keys **only** from the root `.env` (gitignored); keys exported in your shell are ignored. Every key is optional:

| Key in `.env` | Blank or deleted | Set |
|---|---|---|
| `DATABASE_URL` | local Docker Postgres (started for you) | that database, e.g. Supabase |
| `RESEND_API_KEY` | sign-in links print in the terminal, any email works | real email via Resend |
| `ANTHROPIC_API_KEY` | Buddy is off | Buddy answers |

Delete the lines to go fully local; paste them back to use the hosted services. `./dev.sh status` shows which mode each piece is in. Production keys live in Railway (backend) and Vercel (frontend), not in `.env`, so editing `.env` never affects the live site. `./scripts/push-catalog.sh` copies the local catalog to the `DATABASE_URL` in `.env` (first launch only; it refuses a non-empty database).

Current setup: Railway project `degreebuddy` (service `api`, domain `api.degreebuddy.com`), Vercel project `degreebuddy` (root `frontend-v2`, domain `degreebuddy.com`; `www` redirects to it), Supabase project "Pathfinder (Dev)", DNS at Porkbun. Both Railway and Vercel deploy on every push to `main` of `malachi-gross/DegreeBuddy`.

Recommended default: keep `.env` empty. Develop against local Docker (no keys anywhere on the machine); production keys exist only in Railway and Vercel. For a one-off admin job against Supabase, `railway run <command>` passes Railway's copy to that one command without writing a file. Anyone with a shell where the Railway/Vercel/Supabase CLIs are logged in can read the keys, so log them out where an agent you don't want seeing keys will work.

Run **one** Railway replica (plan state and rate limits are in memory). Everything marked `$` is a command you run yourself. Step 5a lists the backend variables and Step 5b the frontend ones.

## 0. Decide the web address

- **With a domain (recommended):** site at `yourdomain.com` (or a subdomain), API at `api.yourdomain.com`. Sign-in cookies work because both share one registrable domain.
- **No domain yet:** use the Vercel `*.vercel.app` URL and the `/api` rewrite (Step 5, option B). Sign-in works because the browser only talks to Vercel. Resend can only email *your own* address until you verify a domain, so real students can't sign in until you have one.

## 1. Supabase

1. supabase.com → New project. Save the database password.
2. Click **Connect** → **Session pooler**. Copy the string (port **5432**, host `…pooler.supabase.com`, user `postgres.<ref>`). Add `?sslmode=require` to the end. This is your `DATABASE_URL`.
   Do not use the "Direct" string (IPv6 only, Railway can't reach it) or the "Transaction" one (port 6543, breaks migrations).
3. Put it in a shell variable for the next steps:

```
$ export DATABASE_URL='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require'
```

## 2. Create the tables

From the repo:

```
$ cd backend
$ python3 -m venv .venv && source .venv/bin/activate
$ pip install -r degreebuddy/requirements.txt
$ alembic upgrade head
```

Check: `psql "$DATABASE_URL" -c '\dt'` lists `school`, `course`, `program`, `app_user`, `plan`, etc.

## 3. Load the catalog

Copy catalog data from your local dev database (do **not** copy user tables: `app_user`, `auth_session`, `login_token`, `plan`, `plan_version`, `shared_plan`). The free tier is 500 MB; skipping `raw_page` and `parse_cache` (about 55 MB) saves space and the site doesn't read them.

```
$ LOCAL='postgresql://pathfinder:pathfinder-dev-only@localhost:5432/pathfinder'
$ pg_dump "$LOCAL" --data-only --no-owner \
    -t school -t crawl_run -t catalog_edition -t course -t course_alias \
    -t requisite_rule -t program -t program_rule -t review_item \
    -f catalog-data.sql
$ psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f catalog-data.sql
```

If the second command complains about `session_replication_role` permission, wrap instead:
`(echo "SET session_replication_role = replica;"; cat catalog-data.sql) | psql "$DATABASE_URL" -v ON_ERROR_STOP=1`
(Supabase's `postgres` user is allowed to set it.)

Reset the id counters so new rows don't collide:

```
$ psql "$DATABASE_URL" <<'SQL'
select setval(pg_get_serial_sequence('school','id'), (select max(id) from school));
select setval(pg_get_serial_sequence('crawl_run','id'), (select max(id) from crawl_run));
select setval(pg_get_serial_sequence('catalog_edition','id'), (select max(id) from catalog_edition));
select setval(pg_get_serial_sequence('course','id'), (select max(id) from course));
select setval(pg_get_serial_sequence('course_alias','id'), (select max(id) from course_alias));
select setval(pg_get_serial_sequence('requisite_rule','id'), (select max(id) from requisite_rule));
select setval(pg_get_serial_sequence('program','id'), (select max(id) from program));
select setval(pg_get_serial_sequence('program_rule','id'), (select max(id) from program_rule));
select setval(pg_get_serial_sequence('review_item','id'), (select max(id) from review_item));
SQL
```

### Publish the current editions

The site only serves **published** editions. All editions are drafts now. Publish only the current-year ones (1 UNC, 3 NC State, 4 Duke); publishing an older UNC year would archive the current one.

```
$ PYTHONPATH=. python - <<'PY'
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.ingest.publish import publish_edition
S = make_session_factory(make_engine())
for eid in (1, 3, 4):
    with S() as s:
        print(eid, publish_edition(s, eid).status)
PY
```

If it raises `PublishBlocked`, there are open blocking review items; resolve them in the review tool first (or tell me and I'll look). Older UNC years stay drafts for now.

## 4. Resend (email)

1. resend.com → API Keys → create one (`RESEND_API_KEY`).
2. Domains → Add your domain → add the DNS records it shows → wait for "Verified".
3. `MAIL_FROM` = `DegreeBuddy <login@yourdomain.com>`.

Without a verified domain, leave `MAIL_FROM` unset (it uses `onboarding@resend.dev`) and you can only email your own Resend account address.

Sign-in is limited to school email domains (`unc.edu`, `ncsu.edu`, `duke.edu`).

## 5a. Railway (backend)

1. railway.com → New Project → **Deploy from GitHub repo** (push the repo first; I don't push for you).
2. Service → Settings → **Root Directory** = `backend`. It picks up `railway.json` and the `Dockerfile`; the container runs `alembic upgrade head` then the API.
3. Variables: `DATABASE_URL`, `DEGREEBUDDY_SECRET`, `DEGREEBUDDY_APP_ORIGIN`, `DEGREEBUDDY_CORS_ORIGINS`, `RESEND_API_KEY`, `MAIL_FROM`, `ANTHROPIC_API_KEY`, optionally `DEGREEBUDDY_ADMIN_TOKEN`.
   Do **not** set `DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL`, `DEGREEBUDDY_ALLOW_DRAFT` or `DEGREEBUDDY_COOKIE_SECURE`.
4. Settings → Networking → **Generate Domain** (or add custom domain `api.yourdomain.com` and create the CNAME Railway shows).
5. Check: `$ curl https://<railway-domain>/health` returns OK, and `curl https://<railway-domain>/schools` lists the three schools with a `published_edition`.

## 5b. Vercel (frontend)

1. vercel.com → Add New → Project → import the repo. **Root Directory** = `frontend-v2`.
2. Environment variables:
   - **Option A (domain):** `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`, `NEXT_PUBLIC_SITE_URL=https://yourdomain.com`.
   - **Option B (no domain):** `NEXT_PUBLIC_API_URL=/api`, `BACKEND_URL=https://<railway-domain>`, `NEXT_PUBLIC_SITE_URL=https://<project>.vercel.app`. Also set on Railway `DEGREEBUDDY_APP_ORIGIN=https://<project>.vercel.app`.
3. Deploy. Add the custom domain (`yourdomain.com`, plus `www` as a redirect) under Settings → Domains (Option A) and create the DNS records Vercel shows. On Railway set `DEGREEBUDDY_APP_ORIGIN` and `DEGREEBUDDY_CORS_ORIGINS` to the same `https://yourdomain.com`.
4. Redeploy after changing any `NEXT_PUBLIC_*` variable (they are baked in at build).

## 6. Launch checklist

- [ ] `https://<api>/health` OK; `/schools` shows published editions
- [ ] Site loads, school picker works, catalog search returns courses
- [ ] Sign in with a real school email: email arrives, link opens `/auth/verify`, you land signed in, and stay signed in after reload
- [ ] Add courses, reload, plan is still there; sign out and in on another device shows it
- [ ] Auto-plan completes
- [ ] Buddy answers (needs `ANTHROPIC_API_KEY`) and text streams; try a long question (Option B: see below)
- [ ] Share link opens in a private window
- [ ] Railway shows **1** replica

## Troubleshooting

- **`alembic` can't connect / "Network is unreachable":** you used the Direct string. Use the Session pooler string.
- **`prepared statement … already exists`:** you used port 6543. Use 5432.
- **Sign-in link email never arrives:** Resend dashboard → Logs. Usually the domain isn't verified or `MAIL_FROM` isn't on it. Railway logs show `Resend refused…`.
- **Signed in, but reload logs you out (Option A):** API and site must share a parent domain, and `DEGREEBUDDY_CORS_ORIGINS` must equal the site origin exactly (no trailing slash).
- **CORS error in the browser console:** same as above; also check `NEXT_PUBLIC_API_URL` was set before the last Vercel build.
- **Site shows no schools / "no published edition":** Step 3's publish wasn't run against Supabase.
- **First request after a deploy is slow (~6 s):** the catalog is loading into memory; Railway's health check waits for it.
- **Buddy stalls or gets cut off (Option B):** the Vercel rewrite has its own time limit for long responses. Switch to Option A, which streams directly from Railway.
- **Buddy says unavailable:** `ANTHROPIC_API_KEY` missing on Railway.
- **Running out of the 500 MB free tier:** `select pg_size_pretty(pg_database_size('postgres'));` and drop `review_item` data or upgrade.

## Costs to expect

Supabase free tier works for launch; Railway is usage-billed (a few dollars a month for one small container); Vercel hobby is free for non-commercial use (commercial needs Pro); Resend free tier covers 3,000 emails/month; Buddy costs per message, limited to 30/hour per account.
