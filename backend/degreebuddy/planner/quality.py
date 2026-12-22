"""How GOOD a generated plan is, as numbers (validity is checked elsewhere: a plan can pass every audit and still be a poor schedule).

Pure functions over a finished plan; nothing here changes what the planner does. `plan_sweep --quality` reports them over many programs so a
change to the planner's objective can be judged by its effect, not by one plan that looks better.

Course roles: `named` (a requirement names it), `pool` (it counts toward a requirement that accepts many courses, so the planner chose it),
`prereq` (only there because something needs it), `unused` (counts nowhere: should not happen)."""
from __future__ import annotations
from degreebuddy.core.rules import CourseNode, walk


def named_courses(cat, programs: list[str]) -> set[str]:
    named: set[str] = set()
    for slug in programs:
        p = cat.programs.get(slug)
        if p is None or p.rules is None:
            continue
        for sec in p.rules.sections:
            for n in walk(sec.root):
                if isinstance(n, CourseNode):
                    named.update(cat.rep(c) for c in [n.code, *n.aliases, *n.formerly])
    return named


def plan_quality(cat, items, programs: list[str], counted_codes: set[str]) -> dict:
    """items: PlannedItem list. counted_codes: courses the audit counted toward some requirement."""
    named = named_courses(cat, programs)
    counted = {cat.rep(c) for c in counted_codes}
    plan = [i for i in items if i.code]
    needed: set[str] = set()
    for i in plan:
        r = cat.requisites_for(i.code)
        if r is not None and r.root is not None:
            for n in walk(r.root):
                if isinstance(n, CourseNode):
                    needed.add(cat.rep(n.code))

    def role(code: str) -> str:
        c = cat.rep(code)
        return "named" if c in named else "pool" if c in counted else "prereq" if c in needed else "unused"

    level = lambda code: (cat.info(code).level or 0) if cat.info(code) else 0
    roles = {i.code: role(i.code) for i in plan}
    pool = [i for i in plan if roles[i.code] == "pool"]
    named_subjects = {c.split()[0] for c in named}
    subj_count: dict[str, int] = {}
    for i in plan:
        subj_count[i.code.split()[0]] = subj_count.get(i.code.split()[0], 0) + 1
    regular = sorted({i.term for i in items if not _optional(cat, i)})
    last_two = set(regular[-2:])
    loads = [sum(i.credits for i in items if i.term == t) for t in regular]
    total = sum(i.credits for i in items)
    weighted = [sum(_weight(cat, i) for i in plan if i.term == t) for t in regular]
    body = weighted[:-1] or weighted                                                           # the last term is often a short finishing term
    return {
        "difficulty_peak": round(max(body) / (sum(body) / len(body)), 2) if body and sum(body) else 1.0,   # hardest term over the average term: 1.0 is perfectly even
        "total_credits": total,
        "excess_credits": max(0.0, total - (cat.cfg.degree_credits or 0)),
        "courses": len(plan),
        "pool_picks": len(pool),
        "pool_upper": sum(level(i.code) >= 300 for i in pool),                                   # filler picks at 300 level or above
        "pool_lone_subject": sum(subj_count[i.code.split()[0]] == 1 and i.code.split()[0] not in named_subjects for i in pool),   # a one-off subject nothing else in the plan uses
        "pool_back_loaded": sum(i.term in last_two for i in pool),                                # filler picks saved for the last two terms
        "unused": sum(r == "unused" for r in roles.values()),
        "load_spread": (max(loads) - min(loads[:-1] or loads)) if loads else 0,                  # biggest minus smallest term, leaving out the last (often a short finishing term)
        "terms": len(regular),
        "mean_pool_level": round(sum(level(i.code) for i in pool) / len(pool), 1) if pool else 0.0,
    }


def _weight(cat, item) -> int:
    from degreebuddy.planner.generate import difficulty
    return difficulty(item.credits, cat.info(item.code).level if cat.info(item.code) else None)


def _optional(cat, item) -> bool:
    return False       # PlannedItem carries no term kind; summers are rare in generated plans and only widen the spread slightly


def summarize(rows: list[dict]) -> dict:
    """Mean of each metric over plans, for comparing two runs."""
    keys = [k for k in rows[0] if isinstance(rows[0][k], (int, float))] if rows else []
    return {k: round(sum(r[k] for r in rows) / len(rows), 2) for k in keys}
