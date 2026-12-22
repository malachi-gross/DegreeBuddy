#!/usr/bin/env bash
# Run DegreeBuddy on this machine (API on :8000, site on :3000).
#
#   ./dev.sh          start everything
#   ./dev.sh status   show which services are local and which are hosted, then exit
#
# Keys come ONLY from ./.env (gitignored). Every key is optional. Delete a line (or leave it blank)
# and that piece runs locally; paste it back and it uses the hosted service again:
#   DATABASE_URL       blank: local Docker Postgres     set: that database (e.g. Supabase)
#   RESEND_API_KEY     blank: sign-in links print here  set: real email via Resend
#   ANTHROPIC_API_KEY  blank: Buddy is off              set: Buddy answers
# Keys already exported in your shell are ignored, so an empty .env is fully local.
# Production keys live in Railway and Vercel, not here; deleting them from .env never touches the live site.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
LOCAL_DB=postgresql://pathfinder:pathfinder-dev-only@localhost:5432/pathfinder
# Start clean: nothing inherited from the shell, then only what .env says.
. scripts/load-env.sh

DB_MODE=local; [ -n "${DATABASE_URL:-}" ] && DB_MODE="hosted (${DATABASE_URL#*@})" && DB_MODE="${DB_MODE%%/*})"
MAIL_MODE="local (links print in this terminal)"; [ -n "${RESEND_API_KEY:-}" ] && MAIL_MODE="hosted (Resend)"
BUDDY_MODE="off (no ANTHROPIC_API_KEY)"; [ -n "${ANTHROPIC_API_KEY:-}" ] && BUDDY_MODE="on (Anthropic API)"
echo "database: $DB_MODE"
echo "email:    $MAIL_MODE"
echo "buddy:    $BUDDY_MODE"
[ "${1:-}" = status ] && exit 0

export DATABASE_URL="${DATABASE_URL:-$LOCAL_DB}"
if [ "$DATABASE_URL" = "$LOCAL_DB" ]; then
  (cd backend && docker compose up -d db >/dev/null)
  until docker compose -f backend/docker-compose.yml exec -T db pg_isready -U pathfinder >/dev/null 2>&1; do sleep 1; done
fi

# Local-only switches (http cookies, draft catalogs). Any email domain only while mail is local.
export DEGREEBUDDY_ALLOW_DRAFT=1 DEGREEBUDDY_COOKIE_SECURE=0
export DEGREEBUDDY_APP_ORIGIN=http://localhost:3000 DEGREEBUDDY_CORS_ORIGINS=http://localhost:3000
[ -z "${RESEND_API_KEY:-}" ] && export DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL=1

PY=backend/.venv/bin/python
if [ ! -x "$PY" ]; then
  python3 -m venv backend/.venv && "$PY" -m pip install -q -r backend/degreebuddy/requirements.txt
fi

trap 'kill 0' EXIT INT TERM
(cd backend && PYTHONPATH=. ../$PY -m alembic upgrade head && PYTHONPATH=. exec ../$PY -m uvicorn --factory degreebuddy.api.app:create_app --port 8000) &
# The site always talks to the local API in dev, whatever frontend-v2/.env* says.
(cd frontend-v2 && unset BACKEND_URL && NEXT_PUBLIC_API_URL=http://localhost:8000 NEXT_PUBLIC_SITE_URL=http://localhost:3000 exec npm run dev) &
wait
