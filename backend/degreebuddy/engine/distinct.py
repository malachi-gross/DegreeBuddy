"""Groups marked `distinct`: a course may answer only one of the children ("one course for each of the nine categories, no course twice").

Which category a course should fill depends on the others, so the courses are assigned all at once: as many places as possible are filled,
courses already completed first. Taking them one category at a time would call a finished student short."""
from __future__ import annotations
import math
from collections import Counter
from degreebuddy.core.rules import CourseNode, SelectNode, walk
from degreebuddy.engine.pool import bundles_with, match_selector


def places(node, default_credits: float) -> int:
    """How many different courses a child needs."""
    if isinstance(node, SelectNode):
        return node.min_courses if node.min_courses is not None else max(1, math.ceil((node.min_credits or 0) / default_credits))
    return 1


def accepts(node, rep: str, usable, cat) -> bool:
    """Could this course (a class representative) help answer this child? `usable(timing, min_grade)` gives the classes that may count."""
    info = cat.info(rep)
    for n in walk(node):
        if isinstance(n, SelectNode):
            if info is not None and rep in usable(n.timing, n.min_grade) and (match_selector(n.pool, info, cat) or bundles_with(n.pool, rep, cat)):
                return True
        elif isinstance(n, CourseNode) and rep in usable(n.timing, n.min_grade) and rep in {cat.rep(c) for c in [n.code, *n.aliases, *n.formerly]}:
            return True
    return False


def assign(children, held: list[str], usable, cat) -> list[Counter]:
    """For each child, the courses it may NOT use because they are assigned to another child or were not needed. `held` is in order of preference."""
    seats = [i for i, c in enumerate(children) for _ in range(places(c, cat.cfg.default_course_credits))]
    fits = {rep: [i for i, c in enumerate(children) if accepts(c, rep, usable, cat)] for rep in held}
    taken: dict[int, str] = {}                       # seat -> course

    def seat(rep: str, seen: set[int]) -> bool:
        for s, child in enumerate(seats):
            if child in fits[rep] and s not in seen:
                seen.add(s)
                if s not in taken or seat(taken[s], seen):
                    taken[s] = rep
                    return True
        return False
    for rep in held:
        seat(rep, set())
    mine = {rep: seats[s] for s, rep in taken.items()}
    return [Counter({rep: 1_000 for rep in held if fits[rep] and mine.get(rep) != i}) for i in range(len(children))]
