# DegreeBuddy web (v2)

Next.js 15 + Tailwind 4 + TanStack Query, in the "C1 soft pastel" style. Replaces `../frontend` (left untouched until this is ready).

## Run
1. Backend (from `backend/`, with Postgres up via `docker compose up -d` and the catalog loaded):
   `DATABASE_URL=postgresql://pathfinder:pathfinder-dev-only@localhost:5432/pathfinder DEGREEBUDDY_ALLOW_DRAFT=1 uvicorn --factory degreebuddy.api.app:create_app --port 8000`
   (`DEGREEBUDDY_ALLOW_DRAFT=1` is dev-only; it lets the app read an unpublished edition.)
2. Frontend: `cp .env.example .env.local && npm install && npm run dev` → http://localhost:3000

## Checks
`npm run typecheck`, `npm run lint`, `npm run build`. After backend API changes: export `openapi.json` and run `npm run gen:api`.

## What exists
- `/plan`: entry term (fall/spring/summer), optional summer lanes, **Auto-plan** (options dialog, board preview, accept/discard), drag-and-drop semester board with live prerequisite/credit warnings and a degree-progress panel (requirement map).
- `/catalog`, `/catalog/[code]`: search and course pages with requisites. `/programs`, `/programs/[slug]`: pick programs to track.
- Plans live in localStorage only (no accounts yet). The student record is sent to the API per request; nothing is stored server-side.
- Per-school theming: only the `--accent` token changes, from the school config.

## Known gaps
Courses show "requisites not parsed yet" until the LLM requisite stage runs over the full catalog. No "unlocks" list, auto-planner, advisor chat or accounts yet.
