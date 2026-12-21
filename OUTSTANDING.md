# Outstanding work (running list)

Add items as we find them; delete or move to "Done" when finished. Quick, related fixes are done in place and not listed.
Longer background lives in `STATUS.md`.

## UI
- [ ] Tag legend on the plan board (which color = which program / Gen Ed / Elective)
- [ ] Header polish: accent gradient, avatar chip for the signed-in user
- [ ] Dark mode (CSS tokens)
- [ ] Catalog filters (department, credits, gen-ed attribute). Needs API support: `/courses` only takes a text `q`
- [ ] Replace remaining copy-pasted pill buttons (PlanBar, AutoPlan, CoursePicker, Detail, account/sign-in) with `Button`
- [ ] Add-to-plan from Program sample-plan rows and catalog cards
- [ ] Re-check every page at 390 / 768 / 1440 after each UI change (use real device emulation, not plain `--window-size`)

## Data / product
- [ ] Program rules for the ~160 programs with none (in progress, see `Progress log` below)
- [ ] `has_rules` in `/editions/{id}/programs` should mean "rules load and have sections", not "a row exists"
- [ ] Human spot-check of parsed rules before publishing (`spike/data/unc/eval/spot_check.md`, scratchpad sample)
- [ ] ~107 dangling course references not checked; 7 docs parsed under rule language v2 need a v3.1 re-run; 5 programs have `kind` NULL
- [ ] Ask unccatalog@unc.edu about bulk access before production
- [ ] API `CatalogCache` is never invalidated; the API must be restarted after loading rules (add invalidation or a reload endpoint)

## Product features
- [ ] Share link, PDF/ICS export
- [ ] Production mailer for sign-in emails
- [ ] AI advisor chat (needs LLM key)
- [ ] UNC Summer I/II split
- [ ] Second school to prove the adapter abstraction

## Hygiene
- [ ] Run `npm run build` in `frontend-v2` (never run)
- [ ] Retire old `frontend/`, `backend/backend.py`, `backend/app/`; rotate keys in old `.env` files
- [ ] Copy parsed result files out of the scratchpad into the repo
- [ ] `.DS_Store` is tracked in git; add to `.gitignore` and untrack

## Progress log
