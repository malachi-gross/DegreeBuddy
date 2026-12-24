# DegreeBuddy: product plan and implementation approach

Last updated: 22 December 2026

**Goal:** make DegreeBuddy the app students have open on registration day, at many schools.

**Mockup:** https://claude.ai/artifact/Q3DvXENA4i1eKEP8srmiX1 (private to Malachi until shared; seats, times and dates in it are samples)

**How to read this file**

- **Observed** means it was seen on the live site or a school's public page in December 2026.
- **Proposed** means a design decision that can change.
- Types below use TypeScript as a neutral notation. They are **not** the codebase's types: map them to what already exists (see the next section) before adding anything new.

## 0. Status vs the code (reviewed 22 Dec 2026)

The code review the first draft of this plan asked for is done. Running to-do items live in `OUTSTANDING.md`, grouped by the phases in section 9. What exists today is in `STATUS.md`.

| This plan | In the repo today | Decision |
|---|---|---|
| School pack (section 4) | `backend/degreebuddy/schools/base.py` `SchoolConfig` (Python, not a separate file format): theme, labels, email domains, `engine` settings (terms, credit limits, unit name), adapter. A copy is stored in `School.config`. `tests/test_separation.py` already forbids school names in shared code | **Extend `SchoolConfig`; do not add a second pack format.** Missing: portal and cart names, registration windows, equivalents, test-credit rules, sharing rules, `supports` flags, `CourseSource` |
| Equivalents (sections 4, 6) | `CourseAlias` (`same_as`, `formerly`) is catalog-level only. Students can override one requisite warning themselves | Add **published equivalents with source and certainty**; they are not the same thing as aliases or student overrides |
| `RequirementRule` caps (section 7) | Rule language v3.1 (`core/rules.py`) already has `max_courses`, `max_credits`, `sub` limits, `double_count`, `exclusive`. The audit applies them in `engine/evaluate.py` (`_apply_caps`) | Mostly exists. Add a per-rule `source` (url, catalog year, text) for "Why?" and `may_share_with` |
| P0 cap bug (section 2) | Audit percent covers requirements only. The stated degree total is a note, not a check (`engine/audit.py`). The planner models `sub` caps but no handling of a select-level `max_courses` / `max_credits` was found | **Reproduce on a fixture first.** Hypotheses: planner ignores select-level caps; capped courses still fill the degree total; the parsed rule lacks the cap |
| Offering history (section 5) | Nothing: no terms-offered, sections or seat data | New tables, readers, labels, planner rules |
| Registration Day (section 6) | Nothing. Reusable: audit, `validate_plan`, the planner's repair solve, Buddy's proposal cards with Apply and Undo | Swap engine = audit + repair solve with one course forced out |
| First minute (section 7) | `importer/` (UNC audit PDF tuned; NC State and Duke not), `ImportDialog` | Reorder the onboarding; exam and score fields are new |
| Structure (section 8) | Layers already match. The engine makes no network calls. Saved plans have a version and optimistic concurrency | Good fit. Add a schema version to saved plan data |
| Chatbot not the headline | Buddy panel is built; its evals have not been run | Keep it, demote it, evaluate later |

**Pilot scope:** UNC and NC State are the pilot. Duke's catalog is already loaded, so the data model is built for three schools from day one (including linked lecture/discussion sections), but Duke's offering readers sit behind `supports` flags. Go or no-go on Duke for the pilot at the end of Phase 3 (mid-February), based on reader results and spot-check quality.

## 1. Summary

1. Fix plans that break the school's own rules. Nothing else matters if a "100%" plan is wrong.
2. Move everything school-specific into a **school pack**, so a new school is data, not new screens.
3. Add **offering history**, so Auto-plan stops scheduling classes that rarely run.
4. Build **Registration Day**: an ordered list, one-tap "It's full", and a swap that shows the effect on graduation.
5. Launch at UNC and NC State together, then Duke.

### Why this and not a better planner

Schools already offer planning tools:

| School | What students already have |
|---|---|
| UNC | Tar Heel Tracker, including what-if reports |
| NC State | Pack Planner, a degree audit and the Enrollment Wizard in MyPack |
| Duke | Stellic, which the registrar began rolling out in 2024, and a schedule builder in DukeHub |

Coursicle already does seat alerts and backup schedules. DegreeBuddy's opening is combining the two: **what does this swap do to my degree?**

## 2. Fix first

Observed while testing a UNC computer science plan with a neuroscience minor.

| Priority | Problem | Done when |
|---|---|---|
| P0 | Auto-plan scheduled 5 first-year seminars and 5 LFIT courses, though the audit's own text allows one of each. It still showed 100%. At least 16 credits would not count. | Capped courses beyond the limit earn no credit, and Auto-plan never schedules them. |
| P0 | Auto-plan used COMP 487, which had no public offering record, and COMP 423, which had run once. | Section 5 is live. |
| P1 | A reload took about 15 seconds to settle. It showed raw names such as `computer-science-major-bs` and was missing the gen ed tab. | The saved plan and its labels appear together. Raw slugs never render. |
| P1 | The programs list took about 15 seconds to load. | The list is cached and shows a loading state. |
| P1 | COMP 110 was placed in the third semester, delaying everything after it. | Auto-plan places courses with many dependents early. |
| P2 | Searching `comp550` or `comp562` without a space found nothing. | Spaces, hyphens and case are ignored in course codes. |
| P2 | Planned courses were labelled "Done". | Planned, in progress and done are distinct everywhere. |
| P2 | The page header did not mention a 21-credit term. | The header summary includes overloads. |
| P2 | The "Not scheduled" list was confusing. | Each item says why it is there and what to do. |
| P3 | Escape did not close the Import dialog. | Escape closes it and focus returns to the button. |

### Second new-student test (23 Dec 2026)

A UNC Biology B.S. plan showed 100% but would not have graduated the student: the audit that judged Auto-plan was itself too generous. Details, fixes and what is left are in `OUTSTANDING.md`, "New-student test".

| Priority | Problem | Done when |
|---|---|---|
| P0 | Labs and paired courses were missing from the stored rules (CHEM 102 without 102L): 50 UNC and 109 NC State programs. | Every pair on a catalog page is required. |
| P0 | One course filled several general-education slots, or two slots in one major. | A course counts once wherever the page says so. |
| P0 | Auto-plan used a semester that was over, courses students cannot enroll in, and first-year requirements in senior year. | `plan_sweep` finds none of these for any program. |
| P0 | 100% was shown with credits short or parts unchecked. | 100% means nothing is left to do or to confirm. |
| P1 | Auto-plan stopped with no reason when the student's own course had a prerequisite problem. | It names the course and offers to move it. |
| P1 | A full class had no "take it later" answer. | The swap dialog offers it with its cost. |
| P1 | Setup assumed next fall, asked for courses last, and had no path for undecided students. | It opens on the current school year, courses first, with "I'm undecided". |
| P1 | Removing a course, accepting a plan and clearing could not be undone. | Each has Undo. |
| P1 | Search had no ranking or nicknames. | "calc 1" finds MATH 231 first. |
| P2 | Moving a course needed dragging; phone controls were too small. | A menu moves any course; controls are 44 px. |

These already work and should be protected by tests: prerequisite warnings, the overload flag, duplicate blocking, minor tracking, and saving after a reload.

## 3. Features

| # | Feature | What the student gets | Ports to all three? |
|---|---|---|---|
| 1 | Offering history | "Every fall", "Spring only" or "Rarely offered" on each course | Yes |
| 2 | Registration Day | Ordered list, live seats, swaps that protect graduation | Yes |
| 3 | What if I don't get in? | "Miss this and three courses slip a term" | Yes |
| 4 | Two-for-one finder | Courses that meet several remaining needs | Yes, with each school's sharing rules |
| 5 | Better first minute | Import an audit, then see what's left, earliest graduation and biggest risk | Needs a parser per school |
| 6 | Plan around a life | Study abroad terms, pre-med courses, work-hour limits | Yes |
| 7 | Know the class first | Exams, papers and grading from syllabi | UNC and NC State; weaker at Duke |
| 8 | Real student paths | Anonymous routes shared with permission | Yes, once there are users |

**Not now:** professor reviews, homework tracking, or a chatbot as the headline feature.

## 4. School packs

A school pack holds everything that differs between schools. Shared code must never check for a school by name.

```ts
interface SchoolPack {
  id: string;                    // "unc", "ncsu", "duke"
  name: string;
  timeZone: string;              // "America/New_York"
  theme: { header: string; button: string; buttonText: string };
  credit: { unit: "credit" | "unit"; normalMax: number };
  portal: { name: string; url: string; cartName: string };
  registration: RegistrationWindow[];
  catalogYears: CatalogYear[];   // requirements depend on the start year
  equivalents: EquivalentGroup[];
  creditRules: TestCreditRule[]; // AP and similar
  sharingRules: SharingRule[];   // double-counting
  importers: string[];           // audit and transcript parsers
  source: CourseSource;
  supports: {
    liveSeats: boolean;
    history: boolean;
    instructor: boolean;
    syllabi: boolean;
    waitlist: boolean;
  };
}

interface CourseSource {
  listTerms(): Promise<Term[]>;
  fetchSections(term: string, subject: string): Promise<Section[]>;
  fetchSeats(term: string, sectionIds: string[]): Promise<SeatReading[]>;
}
```

The interface uses `supports` to hide features a school cannot provide. It never shows an empty panel.

### What each school publishes

All observed without logging in.

| | UNC | NC State | Duke |
|---|---|---|---|
| Class search | [Class Search](https://reports.unc.edu/class-search/) | [Class Search](https://webappprd.acs.ncsu.edu/php/coursecat/index.php) | [DukeHub](https://dukehub.duke.edu), then Class Search |
| Seats | Available and total | Available and total | Available and total |
| Past terms | [Historical Course Record](https://reports.unc.edu/historical_course_record/), 2016 onward | Term menu goes back to Fall 2010 | Term menu goes back to 2015 |
| Instructor | Not confirmed | Shown | Hidden as `***` in the public view |
| Enroll in | ConnectCarolina | MyPack Portal | DukeHub |

Only a current search was run at NC State and Duke. Confirm that their older terms return complete results.

**Traps for each reader**

- **UNC:** the history page shows fall terms by default. Request spring separately. The class search ignored an old term placed in the web address, so check the term on every returned row.
- **NC State:** some sections list the time as `TBD`, including online ones. Treat those as having no fixed time, not as a conflict.
- **Duke:** "Show Open Classes Only" is on by default. Turn it off, or full classes disappear. Lectures and discussions are separate sections, so students need a valid pair.
- **All:** seat displays mean seats **available** out of total, not seats taken.

### Adding a school

1. Confirm permission and public access.
2. Write or reuse a `CourseSource`. Build readers per student system where possible. A 2023 EDUCAUSE report put Banner at 37% of institutions and PeopleSoft at 21%.
3. Load requirements for each catalog year, starting with the five largest majors.
4. Add equivalents, sharing rules, credit rules, dates, names and colors.
5. Pass the pack checks in section 10.
6. Release to a small group, then everyone.

## 5. Offering history

### Data

```ts
interface Section {
  id: string;
  schoolId: string;
  term: string;                  // "2027-fall"
  courseCode: string;
  crossListed: string[];
  component: "lecture" | "lab" | "discussion" | "other";
  linkedGroup?: string;          // sections that must be taken together
  meetings: { days: number[]; start: string; end: string }[];
  mode: "in-person" | "online" | "hybrid";
  status: "open" | "waitlist" | "closed" | "cancelled";
}

interface SeatReading {
  sectionId: string;
  available: number | null;      // null means unknown, not zero
  total: number | null;
  readAt: string;
}

interface OfferingPattern {
  courseCode: string;
  fallCount: number;             // of the last five falls
  springCount: number;           // of the last five springs
  firstSeen?: string;
  lastSeen?: string;
  label: "every-term" | "fall" | "spring" | "sometimes"
       | "rare" | "new" | "no-recent-record";
}
```

### Labels (proposed starting rules)

Apply the first rule that matches.

| Label | Rule |
|---|---|
| No recent record | 0 of the last five falls and 0 of the last five springs |
| New | First seen within the last three fall or spring terms |
| Every term | At least 4 of 5 in both seasons |
| Fall or spring | At least 4 of 5 in one season, at most 1 of 5 in the other |
| Rare | Two or fewer offerings in total |
| Sometimes | Anything else |

Count a cross-listed course under all its codes. Count a term once, however many sections ran.

**Auto-plan behavior**

- Do not schedule "no recent record" courses unless the student adds and locks them.
- Schedule seasonal courses only in their season.
- Avoid "rare" and "new" courses for required slots. Always keep a backup.
- If a school announces a future schedule, that beats history.

Wording must stay honest: "Ran in 5 of the last 5 falls", never "Will be offered". UNC's own page says history does not predict future terms.

**Test cases (UNC):** COMP 110 appeared in all five falls and springs checked. COMP 423 appeared once, in Spring 2026. COMP 487 did not appear.

## 6. Registration Day

### Flow

1. **Ready:** weekly timetable, four or five classes, backup status and registration time.
2. **Go time:** classes in the order to register, with a reason for each. The student enrolls in the school's portal and taps **Got it** or **It's full**.
3. **Class is full:** up to three swaps, each with its effect on the degree.
4. **All set:** final timetable, plan updated, and an optional seat alert for the lost class.

DegreeBuddy never logs in to the school's portal or enrolls for the student. The student's tap is the record of what happened. Save every tap at once so a refresh loses nothing.

### Registration order

Sort by:

1. How much graduation slips if the student misses the class
2. How many planned courses depend on it
3. How few seats remain
4. How few good swaps exist

### Finding swaps

```ts
function findSwaps(plan, lostCourse, term): Swap[] {
  const candidates = [
    ...otherSections(lostCourse, term),
    ...equivalentCourses(lostCourse, term),
    ...coursesMeetingSameNeed(plan, lostCourse, term),
    waitUntilLater(lostCourse),
  ];

  return candidates
    .filter(c => prerequisitesMet(plan, c))
    .filter(c => corequisitesMet(plan, c))
    .filter(c => noTimeConflict(plan, c))       // checks linked labs too
    .filter(c => c.isWait || seatsNotZero(c))   // unknown stays, with a note
    .map(c => ({ ...c, effect: compare(plan, applyAndRepair(plan, c)) }))
    .sort(byEffect)
    .slice(0, 3);
}
```

`compare` returns the change in graduation term, courses that slip, needs no longer met, credits lost, and how sure the match is.

Sort by graduation change, then needs lost, then certainty, then courses that slip, then seats. Always include "wait" so students see its cost.

**Certainty matters.** Each match is either:

- **Published:** the catalog or department names the equivalent. Show "Counts the same".
- **Unconfirmed:** show "Ask your advisor", never a green check.

| School | Example | Status |
|---|---|---|
| UNC | COMP 283 can be MATH 381 or STOR 315 in the computer science BS | Published |
| Duke | COMPSCI 230 can be 231D or 232 | Published |
| NC State | MA 225 satisfies the CSC 316 prerequisite in place of CSC 226 | Published for the prerequisite. Major credit unconfirmed |

Dropping a class can also break this term. At UNC, COMP 210 requires COMP 283, MATH 381 or STOR 315 before or alongside it, so losing COMP 283 can block COMP 210 too.

### Seats under load

- Read seats on the server and share the result. Never have each phone query the school.
- Check only sections that students are watching. Back off when the school's site slows or returns errors.
- Show the age of every reading: "3 seats, 2 minutes ago".
- If a reading is old, say so and keep the page working. The timetable, order and swaps must not depend on live seats.
- Keep an off switch per school.
- Compute the top swaps before registration opens so "It's full" answers at once.

## 7. The other features

### What if I don't get in?

Reuse the swap engine. For each course next term, force it at least one term later, repair the plan, and compare. Label the result **Critical** (graduation slips), **Watch** (other courses slip) or **Flexible**. Run it in the background and store the result until the plan changes.

### Two-for-one finder

List remaining needs, find courses that meet two or more, then remove matches the sharing rules forbid. Check each result by running the full audit with the course added. Do not add up tags.

This needs the audit to assign courses to requirements properly:

```ts
interface RequirementRule {
  id: string;
  choose: { courses?: number; credits?: number };
  from: CourseFilter;
  maxCourses?: number;           // fixes repeated seminars and LFIT
  maxCredits?: number;
  minGrade?: string;
  mayShareWith: string[];
  source: { url: string; catalogYear: string; text: string };
}
```

Show `source` when a student taps **Why?**, so every result can be checked.

### Better first minute

1. Choose a school.
2. Offer **Import my audit** first and **Start from scratch** second.
3. Show matched courses for review. Never add uncertain matches silently.
4. Show what's left, earliest graduation and biggest risk.

Replace the current AP course search with exam and score fields, using published rules for the student's entry year. Keep imported files out of storage, as the site does now.

### Plan around a life

Add plan limits: terms away, maximum credits per term, blocked hours, required courses such as pre-med, and a target graduation term. If they cannot all fit, name the conflict and offer the smallest change.

### Know the class first

Start with links to public syllabi, then extract exams, papers, attendance and grading. Show the term and source of each fact. UNC System policy requires public syllabi from 2026-27, which covers UNC and NC State but not Duke. Check reuse terms before storing any text.

### Real student paths

Ask students to opt in. Show a path only when at least 10 similar students share it, leave out grades and exact dates, and let anyone withdraw. The number 10 is a proposed starting point.

## 8. Structure

```text
School pages ──> readers (one per source) ──> checks ──> database
                                                         │
School packs ──> requirements, equivalents, rules ───────┤
                                                         ▼
                                       shared planning engine
                                       audit · Auto-plan · swaps
                                                         │
                                                         ▼
                              plan · what if · Registration Day
```

**Rules**

- The planning engine takes a plan, pack and course data, and returns a result. It makes no network calls, so it can be tested and run anywhere.
- One audit function serves the plan page, Auto-plan, What if and Registration Day. Two versions will drift apart.
- Long solves run off the main thread, with a time limit and the best plan found so far.
- A failed import never replaces good data. Keep the last good copy and its date.
- Saved plans carry a version number and are migrated, not discarded.

**Suggested storage**

| Table | Holds |
|---|---|
| `terms`, `courses`, `sections` | Data from each school |
| `seat_readings` | Latest reading and a short history |
| `offering_patterns` | Calculated labels |
| `requirements`, `equivalents` | Rules with catalog year and source |
| `registration_sessions` | Order, taps and chosen swaps |
| `seat_watches` | Student, section and alert choice |
| `source_runs` | Time, result and errors for each import |

Course data is public within the app. Plans, sessions and watches are readable only by their owner, or by someone the owner shares with. Registration Day should work without an account. Alerts need an account or an email address.

## 9. Build order

UNC posted Fall 2024 classes on March 11 and opened carts on March 17, 2024. Duke's Fall 2026 carts opened on March 23, 2026. Fall 2027 dates still need confirming, but **early March 2027 is a sensible target for a working pilot**.

### Phase 0: map the code

- [x] Document the current plan format, audit, solver, catalog import and storage (section 0 and `STATUS.md`).
- [x] List every place that checks for a school by name: shared backend code is clean (`tests/test_separation.py`). Frontend still names schools in `app/page.tsx` (sample plans, unit counts) and `lib/plan.ts` ("Credit before UNC"); move to config in Phase 2.
- [ ] Save sample plans as test fixtures.

### Phase 1: make plans trustworthy

- [ ] Add course and credit caps to the audit and Auto-plan.
- [ ] Fix the P1 and P2 items in section 2.
- [ ] **Exit (reopened 23 Dec 2026):** no Auto-plan result contains credits that the audit rejects, **and** the audit agrees with a real student's official audit for five students per school. The first half was met on 22 Dec, but the audit was too generous, so passing it proved little.

### Phase 2: school packs

- [x] Create the pack format and move UNC, NC State and Duke into it (`SchoolConfig` was extended, not replaced).
- [x] Remove school checks from shared code.
- [x] **Exit:** a small fictional school works using only a pack (`tests/test_phase2_pack.py`).
- [ ] Left for later: per-rule sources, `may_share_with`, equivalents wired into the importer (see `OUTSTANDING.md`).

### Phase 3: offering history

- [ ] Write down the registrar permission already received (section 12): still needs the details from you.
- [x] Tables, storage, labels, Auto-plan rules and the labels in the UI are built and tested against fixtures.
- [ ] Build the UNC and NC State readers (they feed the same tables; waiting on what the permission covers).
- [ ] **Exit:** the UNC test cases in section 5 pass, and 20 courses per school match a manual check.

### Phase 4: Registration Day pilot

- [ ] Build order, swaps, conflicts and "What if I don't get in?"
- [ ] Build the four screens for phones first.
- [ ] Add seat readings, then alerts.
- [ ] **Exit:** 20 students across UNC and NC State finish a practice run.

### Phase 5: Duke and first-minute import

- [ ] Add Duke's reader with linked lecture and discussion sections.
- [ ] Put audit import first and add AP scores.

### Phase 6: expand

- [ ] Two-for-one finder, life limits and syllabi.
- [ ] Add a fourth school using a different student system, to prove the design.
- [ ] Student paths, once enough people have opted in.

**If time runs short before March,** keep offering labels, order, swaps and "It's full". Cut live seats and alerts. Students can read seat counts in the school's portal.

## 10. Testing

**Shared engine**

- A course over a cap earns no credit.
- A course never counts twice unless a sharing rule allows it.
- No plan breaks a prerequisite, corequisite or seasonal rule unless the student overrides it.
- Swaps never overlap with other classes, labs or discussions.
- Losing a corequisite flags the other course.
- `null` seats show as unknown, not full.

**Every school pack**

- At least five real, anonymized audits match the school's result, shared with permission.
- Every requirement and equivalent has a source and catalog year.
- Twenty courses match the public class search.
- Import fails safely when the page layout changes.
- Colors meet a 4.5:1 text contrast ratio.

**On a phone**

- A 390-pixel-wide screen has no sideways scrolling.
- Buttons are at least 44 pixels tall and work with a keyboard and screen reader.
- Registration Day survives a refresh and a lost connection.

## 11. Measuring success

| Question | Measure |
|---|---|
| Is it useful on the day? | Students who open it within an hour of their registration time |
| Do swaps help? | "It's full" taps that end with a chosen swap |
| Are plans right? | Confirmed audit errors per 100 plans |
| Does the first minute work? | New visitors who reach a reviewed plan |
| Do they return? | Students who use it again the next registration season |
| Does it port? | Shared-code changes needed to add a school. The target is zero |

For the 20-student pilot, watch people use it. Percentages from a group that small won't mean much.

## 12. Risks and open questions

| Risk | Response |
|---|---|
| Public pages do not grant permission to collect data at scale | Ask each registrar first. Request an export or approved access |
| A wrong swap delays graduation | Show sources and certainty, and tell students to confirm with an advisor |
| School pages change or go down on registration day | Alerts on failed imports, last good copy, off switch |
| Duke already has Stellic | Lead with the full-class rescue, not planning |
| Requirements change by entry year | Store rules by catalog year. Duke's computer science BS changed for students entering in Fall 2026 |
| Student records are sensitive | Collect little, do not keep imports, allow deletion |

**To answer**

1. Will each registrar allow automated reads, and how often?
2. When does Fall 2027 registration open at UNC and NC State?
3. Do NC State and Duke's older terms return complete sections?
4. Does MA 225 count toward NC State's computer science major?
5. Which majors have the most DegreeBuddy users today?

**Not tested:** Ask Buddy and anything else behind sign-in, export, sharing, and full plans at NC State or Duke.

**Registrar permission:** received. Stated by the project owner on 22 Dec 2026: it covers reading all the course and historical (past-term) pages. Not stated: which schools' offices granted it, whether seat counts are included, any rate limit, the date. Until those are written down, readers keep the 1.2 s spacing between requests and honor `robots.txt`; seat readings stay off. The UNC archive crawl in `OUTSTANDING.md` falls under the same permission.

### Registrar email (kept for reference; already sent)

> Subject: Using public class data in a student planning tool
>
> Hello,
>
> I'm a UNC student building DegreeBuddy, a free tool that helps students plan their degrees and find alternatives when a class fills. I'd like to use your public class listings, including past terms and seat counts, and want to do so in a way that works for your office.
>
> Is there an export or approved access I could use? If not, are automated reads of the public pages allowed, and is there a limit I should follow? I would not access student records or enroll anyone.
>
> Thank you,
> Malachi Gross

## 13. Starting prompt for a coding agent

```text
Read ROADMAP.md in full, including section 0 (status vs the code).
Phase 0 is mapped; the remaining Phase 0 work is fixtures and tests only.

Save sample plans as fixtures and add tests that capture the P0 cap bug
(failing or xfail until fixed). Do not add a framework or replace the database.
Do not change behavior in this step. Finish with a file-by-file plan for
Phase 1 and wait for my approval.
```

## 14. Sources

- UNC: [Historical Course Record](https://reports.unc.edu/historical_course_record/), [computer science BS](https://catalog.unc.edu/undergraduate/programs-study/computer-science-major-bs/), [COMP courses](https://catalog.unc.edu/courses/comp/)
- NC State: [Class Search](https://webappprd.acs.ncsu.edu/php/coursecat/index.php), [how to search](https://studentservices.ncsu.edu/your-classes/registration/search/), [Enrollment Wizard](https://studentservices.ncsu.edu/academics/enrollment-wizard/)
- Duke: [registration dates](https://registrar.duke.edu/registration/), [class scheduling](https://registrar.duke.edu/class-scheduling/), [Schedule Builder](https://registrar.duke.edu/help-guides/schedule-builder/), [computer science BS](https://cs.duke.edu/undergraduate/degrees/BS), [230 substitutes](https://cs.duke.edu/undergraduate/bulletin-fall-summer2025-undergrads)
- [Duke Chronicle on the Stellic rollout](https://dukechronicle.com/article/2024/11/duke-university-stellic-rollout-office-of-the-university-registrar-dukehub-degree-management-system-support-across-duke-schools-undergraduate-graduate)
- [EDUCAUSE on student system use, 2023](https://er.educause.edu/articles/2023/7/the-educause-technology-solutions-market-dashboard-enterprise-resource-planning-erp-systems)
