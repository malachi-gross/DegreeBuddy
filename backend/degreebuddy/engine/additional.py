"""Requirements that need courses of their own: "five additional COMP courses", "two more courses", "remaining electives".

A course another requirement of the same program already uses must not be counted again there, or the audit calls a degree complete that is
one course short. A node needs its own courses when the rule says so (`exclusive`) or when its label opens by saying so; the wording matters
because the parsed rules seldom set the flag. Everything else keeps sharing, which programs do allow (a major course that also meets a
general-education category). Overlaps a school states are respected: a section marked `double_count: allowed`, or a page that says double
counting is allowed. Shared by the audit (engine/audit.py) and the planner (planner/generate.py) so both read the rule the same way."""
from __future__ import annotations
import re
from dataclasses import dataclass
from degreebuddy.core.rules import GroupNode, NOfNode, ProgramRequirements, Section, SelectNode, walk

_NUM = r"(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)"
_COUNT = rf"{_NUM}(?:\s+(?:or\s+more|(?:or|to)\s+{_NUM}))?"
# only an opening counts: "Two additional courses", "STEM Concentration: Additional Math Elective", but not "9 credits plus 3 additional",
# "at most 1 course from another department" or "Three or more courses"
_OPENING = re.compile(rf"^(?:[^:]*:\s*)?(?:(?:select|choose|at least|an?|the)\s+)*(?:(?:{_COUNT})\s+(?:additional|remaining|other|more)|additional|remaining)\b", re.I)
_SHARING_STATED = re.compile(r"double[- ]counting (?:is )?allowed|(?:can|may) (?:be used to )?fulfill (?:multiple|two or more|more than one) requirements", re.I)


def needs_own_courses(node) -> bool:
    if node.exclusive:
        return True
    if not (isinstance(node, (SelectNode, NOfNode)) or (isinstance(node, GroupNode) and node.type == "any_of")):
        return False                    # an all_of titled "Additional Requirements" is a heading, not a count of extra courses
    text = re.sub(r"\([^)]*\)", " ", node.label or node.note or "").strip()       # "Four (4) additional", "(may be taken for an additional 6 hours)"
    return bool(_OPENING.match(re.sub(r"\s+", " ", text)))


@dataclass
class Unit:
    """A requirement that needs its own courses, and the section it sits in."""
    section: Section
    node: object
    ids: frozenset[int]                 # id() of every node in it


def additional_units(rules: ProgramRequirements) -> list[Unit]:
    if any(c.kind in ("no_double_count", "overlap_limit") and not c.sections and _SHARING_STATED.search(c.text) for c in rules.constraints):
        return []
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


def competes(unit: Unit, other: Section, node=None) -> bool:
    """Do courses used in section `other` (by its requirement `node`) stop counting toward `unit`? Which either/or track is in force is the
    caller's business. Free electives never take a course away, and a pool defined by category tags (general education) in another section shares."""
    own = unit.section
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
