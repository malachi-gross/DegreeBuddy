"""Prompts for the LLM rule parsers. The rule language itself is defined (and enforced) by core/rules.py;
the prompts only tell the model how to read catalog text into it."""
import json
from degreebuddy.core.rules import ProgramRequirements, Requisites

REQUISITE_SYSTEM = """You convert a university course's requisite text into a strict JSON rule tree for a degree-audit engine.
Output ONLY one JSON object (no prose, no markdown) that validates against the JSON Schema below.

Rules:
- Use ONLY the given text. Never use outside knowledge of the catalog; never guess what a course "probably" requires.
- Bare numbers inherit the most recent subject prefix ("MATH 130, 152, 210" = MATH 130, MATH 152, MATH 210). "CHEM 261 or 261H" = two alternatives.
- Cross-listed notation like "PSYC/ NSCI 395" is ONE course known by two codes: course node with `code` + `aliases`.
- "At least 2 of the following ..." => n_of (n=2). "Two courses in COMP numbered 400 or above" => select with Filter(subjects, level_min). Plain AND/OR => all_of/any_of.
- Sections like "Prerequisites, ...; Corequisite, ...; Pre- or corequisite, ..." set `timing` (before / concurrent_only / concurrent_ok); different sections are ANDed unless the text says otherwise.
- Grade statements set `min_grade` on exactly the courses they apply to.
- Non-course conditions (permission, standing, major, admission, test score, GPA...) become condition nodes with the right `kind` and the original phrase in `text`.
- "Recommended", "helpful", "expected but not required" text must NOT create a requirement: put it in `advisories`.
- If a statement cannot be structured safely: confidence "low", put the whole text in `unparsed`, explain in `ambiguities`. List anything a human should double-check in `ambiguities`.
- No requisite statements at all: root = null.
- course codes look like "COMP 110"; level bounds are inclusive ("above 520" => level_min 521).

JSON Schema:
"""

PROGRAM_SYSTEM = """You convert a university catalog requirement page (a program, or a general-education framework) into a strict JSON rule tree for a degree-audit engine.
Output ONLY one JSON object (no prose, no markdown) that validates against the JSON Schema below.

Rules:
- Use ONLY what the text says. Never use outside knowledge or invent courses/rules. Unclear things go to `ambiguities` and lower `confidence`; text you refuse to structure goes to `unparsed`.
- The input `blocks` are the page in reading order: heading / text / table (rows: header|course|or_course|comment, with `codes`, `title`, `credits`, `footnotes` markers) / footnotes (items).
- Table `header` rows start a Section. Course rows are all required unless a header/comment/footnote says choose/at least. `or_course` rows are alternatives to the row(s) above (any_of). A row's `codes` are ONE course under several cross-listed subject codes: CourseNode.code + aliases.
- A row with `with_codes` is several courses in one cell ("CHEM 102 & 102L"): ALL are required, so it is an all_of of the row's course and each entry of `with_codes`. In a list to choose from, such a row is one option: a `bundles` entry, or an all_of inside the choice.
- "A course may fulfill only one of these categories": set `distinct`: true on the all_of that holds the categories. "Within the first academic year": set `within_terms`: 2 on each requirement it covers.
- A `plan` block is a semester grid that lists the REQUIRED courses: every course row is required, `or_codes` are alternatives, `with_codes` go together, `indent` rows are the options of the "Select one" row above, and a comment row such as "Technical Elective" (one row per course, with its credits) says how much to take from the elective list of that name further down.
- `comment` rows often hold selection logic: use select (Selector include/exclude Filters, min/max courses or credits, `sub` limits for sub-counts and caps) or n_of. Several subject-wide rules = several include Filters (union); exceptions = exclude Filters; lecture+lab units that count as one pick = Filter.bundles.
- Entering-class limits ("students entering fall 2025 or later", "before the 2024-2025 cohort") become `when` with kind "cohort" and `values` in the form '2025-fall+' (that term or later), '2025-fall-' (that term or earlier) or '2025-fall' (exactly); an academic year means its fall term, and "before X" means the term just before X (before fall 2024 = '2024-summer-'). Keep the original wording in `text`.
- Footnote markers refer to the footnotes block: apply them (min_grade on exactly the named courses; caps via max_* or `sub`; `note`; `when` for conditional rules; exclusions via Selector.exclude). Honors/FY-Launch informational footnotes: `note` at most.
- "Recommended / helpful / encouraged" goes to `advisories`, never the tree.
- Page-level statements (GPA, residency, overlap, mutual exclusion, ordering, substitution, credit-source rules, section-scoped rules) go to `constraints` using the specific kinds with `codes` / `sections` / `value` filled.
- Either/or degree tracks: Sections sharing `alternative_of`, with `track` naming the choice. Suggested (non-required) groupings: optional=true. Stated ranges: CreditRange. Do not sum credits yourself; use stated totals only.
- Attribute filters are namespaced "school.name:VALUE" (or "school.name:*"). Use ONLY namespaces/values given in the input's `attribute_hints`, or printed on the page; if you must infer one, say so in `ambiguities`.
- Level bounds are inclusive ("above 520" => level_min 521).
- General-education frameworks (input kind "gen_ed"): each curriculum component is a Section; courses satisfying a category are identified by ATTRIBUTE, select with Filter(attributes=["school.name:CODE"]).
  Extra block kinds appear: `category_page` (a category's own rules, `approved_course_count`, and `attribute_tags_on_those_courses`: the category's own code is the tag whose count equals approved_course_count; other tags are courses that ALSO count elsewhere, and a course carrying several tags may satisfy any ONE of them) and `attribute_tags` (every tag with its course count).
  Never invent a code that is not in `attribute_tags` or printed on a page; where you infer a mapping, say so in `ambiguities`.

JSON Schema:
"""


def requisite_system() -> str:
    return REQUISITE_SYSTEM + json.dumps(Requisites.model_json_schema())


def program_system() -> str:
    return PROGRAM_SYSTEM + json.dumps(ProgramRequirements.model_json_schema())
