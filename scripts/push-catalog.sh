#!/usr/bin/env bash
# Copy the catalog (not accounts or plans) from local Docker Postgres to the hosted database in ./.env,
# then publish the current editions. Only for an EMPTY hosted catalog (first launch); it refuses otherwise.
#   ./scripts/push-catalog.sh            migrate + copy + publish editions 1 3 4
#   EDITIONS="1 3 4 5" ./scripts/push-catalog.sh
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/load-env.sh
[ -n "${DATABASE_URL:-}" ] || { echo "DATABASE_URL is blank in .env: nothing hosted to push to." >&2; exit 1; }
PY=$PWD/backend/.venv/bin/python
TABLES="school crawl_run catalog_edition course course_alias requisite_rule program program_rule review_item"

(cd backend && PYTHONPATH=. "$PY" -m alembic upgrade head)
n=$(psql "$DATABASE_URL" -Atc "select count(*) from school")
[ "$n" = 0 ] || { echo "Hosted database already has $n schools; not copying over it." >&2; exit 1; }

dump=$(mktemp -t catalog-data).sql
args=(); for t in $TABLES; do args+=(-t "$t"); done
docker compose -f backend/docker-compose.yml exec -T db pg_dump -U pathfinder -d pathfinder --data-only --no-owner "${args[@]}" > "$dump"
(echo "SET session_replication_role = replica;"; grep -Ev '^\\(un)?restrict ' "$dump") | psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 >/dev/null
rm -f "$dump"
for t in $TABLES; do
  psql "$DATABASE_URL" -Atqc "select setval(pg_get_serial_sequence('$t','id'), coalesce((select max(id) from $t), 1))" >/dev/null
done

(cd backend && EDITIONS="${EDITIONS:-1 3 4}" PYTHONPATH=. "$PY" - <<'PY'
import os
from degreebuddy.db.session import make_engine, make_session_factory
from degreebuddy.ingest.publish import publish_edition
S = make_session_factory(make_engine())
for eid in map(int, os.environ["EDITIONS"].split()):
    with S() as s:
        print("edition", eid, publish_edition(s, eid).status)
PY
)
psql "$DATABASE_URL" -Atc "select 'hosted size: ' || pg_size_pretty(pg_database_size(current_database()))"
