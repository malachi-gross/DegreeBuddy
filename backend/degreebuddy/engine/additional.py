"""Requirements that may not count a course used elsewhere in the program: "five additional COMP courses", "remaining electives", elective pools.

A course another requirement already uses must not be counted again there, or the audit calls a degree complete that is one course short.
Two strengths:
- "Additional" requirements need courses of their own: the rule says so (`exclusive`) or the label opens by saying so. The wording matters
  because the parsed rules seldom set the flag.
- Plain elective pools ("Four biology electives") refuse only the courses their own section requires by name, or takes from a named list that is
  one option of a choice ("two of these five: ..., one course from this list"). A spare option of "one of these" stays free, and a running total
  ("a total of 10 HIST courses") counts everything.
All other sharing is left alone, since programs do allow it (a major course that also meets a general-education category). Overlaps a school
states are respected: a section marked `double_count: allowed`, or a page that says double counting is allowed. Shared by the audit
(engine/audit.py) and the planner (planner/generate.py) so both read the rule the same way."""
from __future__ import annotations
import re
from dataclasses import dataclass
from degreebuddy.core.rules import CourseNode, GroupNode, NOfNode, ProgramRequirements, Section, SelectNode, walk
from degreebuddy.engine.pool import bundles_with, match_selector

_NUM = r"(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)"
_COUNT = rf"{_NUM}(?:\s+(?:or\s+more|(?:or|to)\s+{_NUM}))?"
# only an opening counts: "Two additional courses", "STEM Concentration: Additional Math Elective", but not "9 credits plus 3 additional",
# "at most 1 course from another department" or "Three or more courses"
_OPENING = re.compile(rf"^(?:[^:]*:\s*)?(?:(?:select|choose|at least|an?|the)\s+)*(?:(?:{_COUNT})\s+(?:additional|remaining|other|more)|additional|remaining)\b", re.I)
_TOTAL = re.compile(r"\btotal\b|^of the\b", re.I)          # "Five classes total (including the core course)"
_SHARING_STATED = re.compile(r"double[- ]counting (?:is )?allowed|(?:can|may) (?:be used to )?fulfill (?:multiple|two or more|more than one) requirements", re.I)


def _text(node) -> str:
    """The label without its asides: "Four (4) additional", "(may be taken for an additional 6 hours)"."""
    return re.sub(r"\s+", " ", re.sub(r"\([^)]*\)", " ", node.label or node.note or "")).strip()


def needs_own_courses(node) -> bool:
    if node.exclusive:
        return True
    if not (isinstance(node, (SelectNode, NOfNode)) or (isinstance(node, GroupNode) and node.type == "any_of")):
        return False                    # an all_of titled "Additional Requirements" is a heading, not a count of extra courses
    return bool(_OPENING.match(_text(node)))


def is_elective_pool(node) -> bool:
    """A pool of particular courses, as opposed to free electives, a category tag or a running total."""
    return (isinstance(node, SelectNode) and not any(f.any_course for f in node.pool.include) and not all(f.attributes for f in node.pool.include)
            and not _TOTAL.search(_text(node)))


def named_options(root) -> list[SelectNode]:
    """Pools that are one option of a choice and list their courses by code: whichever course is taken from one fills that option."""
    return [c for n in walk(root) if isinstance(n, NOfNode) or (isinstance(n, GroupNode) and n.type == "any_of") for c in n.children
            if isinstance(c, SelectNode) and all(f.codes or f.bundles for f in c.pool.include)]


@dataclass
class Unit:
    """A requirement that may not count some courses used elsewhere, and the section it sits in."""
    section: Section
    node: object
    ids: frozenset[int]                 # id() of every node in it
    named_only: bool = False            # an elective pool: refuses only what its own section requires by name


def own_course_units(rules: ProgramRequirements, cat) -> list[Unit]:
    """Every such requirement of a program. Elective pools come first: what they take is then unavailable to the "additional" ones after them.
    Kept with the catalog view, because every audit asks."""
    cache = cat.__dict__.setdefault("_own_course_units", {})
    if id(rules) not in cache:
        cache[id(rules)] = (rules, [] if _sharing_stated(rules) else _elective_units(rules, cat) + _additional_units(rules))    # holding `rules` keeps its id from being reused
    return cache[id(rules)][1]


def _sharing_stated(rules: ProgramRequirements) -> bool:
    return any(c.kind in ("no_double_count", "overlap_limit") and not c.sections and _SHARING_STATED.search(c.text) for c in rules.constraints)


def _additional_units(rules: ProgramRequirements) -> list[Unit]:
    out: list[Unit] = []
    def visit(sec, node):
        if needs_own_courses(node):
            out.append(Unit(sec, node, frozenset(id(n) for n in walk(node))))
            return
        for c in getattr(node, "children", None) or []:
            visit(sec, c)
    for sec in rules.sections:
        visit(sec, sec.root)
    return out


def _elective_units(rules: ProgramRequirements, cat) -> list[Unit]:
    """A pool with nothing in it but named courses is left alone: it means taking one of them again ("EXSS 593 for an additional 6 hours")."""
    out: list[Unit] = []
    def counts(node, info):
        return match_selector(node.pool, info, cat) or bool(bundles_with(node.pool, info.code, cat))
    def visit(sec, node, named, reps):
        if needs_own_courses(node):
            return
        if is_elective_pool(node) and any(counts(node, i) for i in named) and any(counts(node, i) for i in cat.courses.values() if cat.rep(i.code) not in reps):
            out.append(Unit(sec, node, frozenset({id(node)}), named_only=True))
        for c in getattr(node, "children", None) or []:
            visit(sec, c, named, reps)
    for sec in rules.sections:
        if not sec.optional and sec.double_count != "allowed":
            codes = [n.code for n in walk(sec.root) if isinstance(n, CourseNode)] + [c for n in named_options(sec.root) for f in n.pool.include for c in [*f.codes, *(x for b in f.bundles for x in b)]]
            named = [i for c in codes if (i := cat.info(c)) is not None]
            visit(sec, sec.root, named, {cat.rep(i.code) for i in named})
    return out


def competes(unit: Unit, other: Section, node=None) -> bool:
    """Do courses used in section `other` (by its requirement `node`) stop counting toward `unit`? Which either/or track is in force is the
    caller's business. Free electives never take a course away, and a pool defined by category tags (general education) in another section shares."""
    own = unit.section
    if unit.named_only:
        return own is other and (not isinstance(node, SelectNode) or (node is not unit.node and any(node is x for x in named_options(own.root))))
    if isinstance(node, SelectNode):
        if any(f.any_course for f in node.pool.include) or (own is not other and all(f.attributes for f in node.pool.include)):
            return False
    if own is other:
        return True
    if own.optional or other.optional or "allowed" in (own.double_count, other.double_count):
        return False
    if own.alternative_of and own.alternative_of == other.alternative_of:
        return (own.track or own.name) == (other.track or other.name)
    return True
