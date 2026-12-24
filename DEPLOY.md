# Hosting DegreeBuddy: Supabase + Railway + Vercel

| Piece | Where | Why |
|---|---|---|
| Database | Supabase (Postgres) | catalog + accounts + saved plans |
| Python API | Railway (Docker, `backend/`) | needs an always-on server (planner, Buddy streaming, in-memory state) |
| Website | Vercel (`frontend/`) | Next.js |
| Email | Resend | sign-in links |

## Local vs hosted (the switch)

`./dev.sh` runs the API (:8000) and site (:3000) on your machine. It reads keys **only** from the root `.env` (gitignored); keys exported in your shell are ignored. Every key is optional:

| Key in `.env` | Blank or deleted | Set |
|---|---|---|
| `DATABASE_URL` | `./dev.sh` refuses to start (there is no local database) | the database the API uses (Supabase) |
| `RESEND_API_KEY` | sign-in links print in the terminal, any email works | real email via Resend |
| `ANTHROPIC_API_KEY` | Buddy is off | Buddy answers |

`DATABASE_URL` is required (the database is hosted; there is no local Postgres). Blank `RESEND_API_KEY` and `ANTHROPIC_API_KEY` still run those pieces locally. `./dev.sh status` shows which mode each piece is in. Production keys live in Railway (backend) and Vercel (frontend), not in `.env`, so editing `.env` never affects the live site.

Current setup: Railway project `degreebuddy` (service `api`, domain `api.degreebuddy.com`), Vercel project `degreebuddy` (root `frontend`, domain `degreebuddy.com`; `www` redirects to it), Supabase project "Pathfinder (Dev)" (the name predates the rename; rename it in the Supabase dashboard if you like), DNS at Porkbun. Note that `./dev.sh` now writes to the database in `.env`, so use a separate Supabase project for development once the site has real users. Both Railway and Vercel deploy on every push to `main` of `malachi-gross/DegreeBuddy`.

Dev uses a Supabase database, so `.env` needs `DATABASE_URL` (a dev/non-production project is best); other production keys exist only in Railway and Vercel. For a one-off admin job against Supabase, `railway run <command>` passes Railway's copy to that one command without writing a file. Anyone with a shell where the Railway/Vercel/Supabase CLIs are logged in can read the keys, so log them out where an agent you don't want seeing keys will work.

Run **one** Railway replica (plan state, rate limits and the planning line are in memory). Everything marked `$` is a command you run yourself. Step 5a lists the backend variables and Step 5b the frontend ones.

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

The catalog is already loaded in Supabase (the one-time copy from the old local Postgres is done, and the local database has been removed). To add or refresh a school or edition, run the ingest tools against the hosted database, e.g. `DATABASE_URL=... python -m degreebuddy.ingest.cli load unc` from `backend/`, then publish the edition.

## 4. Resend (email)

1. resend.com → API Keys → create one (`RESEND_API_KEY`).
2. Domains → Add your domain → add the DNS records it shows → wait for "Verified".
3. `MAIL_FROM` = `DegreeBuddy <login@yourdomain.com>`.

Without a verified domain, leave `MAIL_FROM` unset (it uses `onboarding@resend.dev`) and you can only email your own Resend account address.

Sign-in is limited to school email domains (`unc.edu`, `ncsu.edu`, `duke.edu`).

## 5a. Railway (backend)

1. railway.com → New Project → **Deploy from GitHub repo** (push the repo first; I don't push for you).
2. Service → Settings → **Root Directory** = `backend`. It picks up `railway.json` and the `Dockerfile`; the container runs `alembic upgrade head` then the API.
3. Variables: `DATABASE_URL`, `DEGREEBUDDY_SECRET`, `DEGREEBUDDY_APP_ORIGIN`, `DEGREEBUDDY_CORS_ORIGINS`, `RESEND_API_KEY`, `MAIL_FROM`, `ANTHROPIC_API_KEY`, optionally `DEGREEBUDDY_ADMIN_TOKEN` and `DEGREEBUDDY_ADMIN_EMAILS` (comma-separated addresses that may open the review dashboard at `/admin`; blank means nobody). Recommended: `DEGREEBUDDY_WARM_CACHE=1` (builds each school's newest catalog in the background at startup, so the first student after a restart does not wait about 15 s for it).
   Do **not** set `DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL`, `DEGREEBUDDY_ALLOW_DRAFT` or `DEGREEBUDDY_COOKIE_SECURE`.
4. Settings → Networking → **Generate Domain** (or add custom domain `api.yourdomain.com` and create the CNAME Railway shows).
5. Check: `$ curl https://<railway-domain>/health` returns OK, and `curl https://<railway-domain>/schools` lists the three schools with a `published_edition`.

**Busy moments.** Auto-plan runs 2 at a time (`DEGREEBUDDY_MAX_PLANNERS`) and replacements 4 at a time (`DEGREEBUDDY_MAX_SWAPS`). Others wait in line: up to 20 (`DEGREEBUDDY_PLANNER_QUEUE`) and 60 (`DEGREEBUDDY_SWAP_QUEUE`), for at most 60 seconds (`DEGREEBUDDY_QUEUE_WAIT`). After that the site asks again twice by itself, then says to try later. Give the server more CPU before raising the first two numbers.

**Visitor addresses.** The Dockerfile sets `DEGREEBUDDY_CLIENT_IP_HEADER=x-real-ip`, which Railway fills in. With Option B every request reaches Railway from Vercel, so all students share the per-network limits; use Option A for real traffic.

**Python packages.** The server and CI install the exact versions in `backend/degreebuddy/requirements.lock`. To update them, run the command at the top of that file, then the tests.

## 5b. Vercel (frontend)

1. vercel.com → Add New → Project → import the repo. **Root Directory** = `frontend`.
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

## After changing a school's config

`schools/*/config.py` is copied into the database when a catalog is crawled, so editing it changes nothing on the site by itself. Run `DATABASE_URL=... python -m degreebuddy.tools.sync_schools` (add `--dry-run` first to see what would change). Do this once after the Phase 2 deploy.
