# UI review (Dec 2026)

Method: every page captured for both schools (UNC, NC State) at 1440 px and at 390 px using real mobile emulation (scratchpad `ui/`, 36 images; a seeded 8-term plan for the plan page). Not yet reviewed: the audit modal, share dialog, auto-plan dialog, add-course dialog, signed-in account page, 768 px. The Next dev badge and "3 Issues" pill in the images are dev-only overlays, ignore them.

## A. Identity (the biggest gap)
1. **No front door.** `/` redirects straight to `/plan`. A first-time visitor lands in a tool with no statement of what it is or why to trust it.
2. **Name.** "DegreeBuddy" is generic (not checked for existing products or trademarks; do that before investing in a logo).
3. **Logo / favicon.** The mark is a generic zigzag in a rounded square. There is no favicon, `public/` folder, share image or page metadata beyond a title.
4. **School identity is one color and a name pill.** UNC and NC State are the same layout, same pastel-blue canvas, same copy; NC State is just red. Nothing school-specific: no wordmark, no vocabulary (UNC "IDEAs in Action", FC-GLOBAL; NC State GEP), no school tagline.
5. **Look reads as template.** One typeface (Outfit) at 600 to 700 weight everywhere, 24 px radii, pill buttons everywhere, pastel fills, soft shadows. Page titles ("Your four-year plan", "Course catalog") have the same weight as card titles. No point of view.
6. **Voice is generic** ("Start with what you are studying", "Needs a look").

## B. Components
7. **Eight native `<select>`s**: entry term, entry year (`app/plan/page.tsx:129,132`), school (`Shell.tsx:44`), saved plan (`PlanBar.tsx:50`), catalog subject (`catalog/page.tsx:31`), course status on every board card (`Board.tsx:47`), add-to-plan term (`AddToPlan.tsx:36`), course picker term (`CoursePicker.tsx:43`), auto-plan terms (`AutoPlan.tsx:49`).
8. **Native checkboxes and radios** (Show summers, Audit available, auto-plan options).
9. **No button hierarchy.** The plan toolbar has six pill controls of equal weight (term, year, summers, credits, Auto-plan, Print, Clear). A credit total looks like a button.
10. **Stacked banners** above every page: the "Developer preview" banner plus "saved only in this browser". Dismissal is not remembered.

## C. Pages
- **Plan (desktop).** Eight tall term columns make a 1,900 px page. About a third of the cards are "Free elective" placeholders that are as loud as real courses and say the same thing three times (title "Elective", tag "Free", body "Free elective"). Every CS course is the same blue, so color tells you nothing past program. Each card carries five lines plus a native status select. The progress card says "100%" and "Needs a look" together.
- **Plan (mobile, real emulation).** The **Sign in button is clipped off the right edge and wraps to two lines**; the school name truncates ("NC State Univers…"). My earlier overflow check missed this because the shell uses `overflow-x-clip`, which hides the cut-off; the check was not reliable. Two banners plus six controls fill more than a screen before the first course.
- **Catalog.** Page title column is narrower than the header; 10,674 courses in one scroll; only a subject filter; no add-to-plan; Gen Ed tags are raw codes (FC-GLOBAL, COMMBEYOND) with no meaning shown.
- **Programs.** 93 identical cards, each with "Audit available" (the filter is on, so the label says nothing) and a Track button. No grouping (B.A. and B.S. of the same major are not adjacent in a useful way; concentrations show as separate majors).
- **Program detail.** The sample plan is a text dump; no audit preview; narrow column.
- **Sign in.** A small card with no brand or context.

## D. Proposed order
1. **Identity direction (needs your decisions).** Name, mark, type pairing, palette, what "school theming" means (see D1), voice. I'd show 2 or 3 complete directions on the real plan page for both schools before building any.
2. **Design system.** Custom select/listbox, checkbox, switch, popover; button hierarchy; banner policy; tokens that a school config can override (accent, secondary, wordmark, tagline, Gen Ed naming) as data, not school names in shared code.
3. **Page work:** shell and mobile header; plan board density (collapse free electives into one per-term chip, status as an icon menu); programs and catalog (filters, grouping, add-to-plan); program detail with audit preview; a real home/landing page; sign-in.
4. **Features after that:** major + concentration as one choice, planner preferences, "rules under review" state for low-confidence programs, skipped-requirement note stored with the plan, ICS export.

### D1. Open question for the identity work
How far should a school change the product: accent only, or also wordmark, tagline, vocabulary and Gen Ed naming? The planner already carries a school's own terms through its config; the UI can do the same.
