"""Filter / Selector matching: does a catalog course belong to a pool? Pure, no student state except `surplus` for overflow pools."""
from __future__ import annotations
from degreebuddy.core.rules import Filter, Selector
from degreebuddy.engine.catalog import CatalogView, CourseInfo


def attr_match(info: CourseInfo, spec: str) -> bool:
    ns, _, val = spec.partition(":")
    have = info.attributes.get(ns, [])
    return bool(have) if val == "*" else val in have


def filter_is_unmatchable(f: Filter, cat: CatalogView | None = None) -> bool:
    """Membership can't be computed from catalog data: pure 'by approval' / description-only terms, or attributes
    from a namespace the catalog does not supply (so 'no match' would be a guess, not a fact)."""
    if cat is not None and f.attributes and not any(a.partition(":")[0] in cat.attr_namespaces for a in f.attributes):
        return True
    structured = (f.codes or f.subjects or f.attributes or f.bundles or f.suffixes or f.overflow_from or f.any_course
                  or f.level_min is not None or f.level_max is not None or f.credits_min is not None or f.credits_max is not None)
    return not structured


def _only_bundles(f: Filter) -> bool:
    return bool(f.bundles) and not (f.codes or f.subjects or f.attributes or f.suffixes or f.overflow_from or f.any_course
                                    or f.level_min is not None or f.level_max is not None)


def needs_confirmation(f: Filter, info: CourseInfo, cat: CatalogView) -> str | None:
    """Why a match on this filter does not prove the course counts, or None. The filter's wording asks for more than its criteria can check
    ("any course", described as "approved humanities course"), it needs someone's approval, or the only tag it matches on belongs to special
    sections of the course. A list of named courses speaks for itself."""
    if f.by_approval:
        return f.description or "it needs approval"
    if f.description and not (f.codes or f.bundles):
        return f.description
    if f.attributes:
        hit = [a for a in f.attributes if attr_match(info, a)]
        if hit and all(a in cat.cfg.section_only_attributes for a in hit):
            return cat.cfg.section_only_attributes[hit[0]]
    return None


def confirmation(sel: Selector, info: CourseInfo, cat: CatalogView, applies=lambda f: True, surplus=None) -> str | None:
    """Why the course's place in the pool must be confirmed by a person, or None if some filter settles it."""
    why = [needs_confirmation(f, info, cat) for f in sel.include if applies(f) and match_filter(f, info, cat, surplus)]
    return None if not why or None in why else why[0]


def match_filter(f: Filter, info: CourseInfo, cat: CatalogView, surplus: dict[str, set[str]] | None = None) -> bool:
    """Does this ONE course belong? A bundle (lecture + lab) belongs only as a whole, so its members never match alone: see `bundles_with`."""
    if filter_is_unmatchable(f, cat) or _only_bundles(f):
        return False
    if f.codes and info.code not in cat.code_union(tuple(f.codes)):
        return False
    if f.subjects and not (set(f.subjects) & info.subjects):
        return False
    if f.level_min is not None and (info.level is None or info.level < f.level_min):
        return False
    if f.level_max is not None and (info.level is None or info.level > f.level_max):
        return False
    if f.attributes and not any(attr_match(info, a) for a in f.attributes):
        return False
    if f.credits_min is not None and info.credits_min < f.credits_min:
        return False
    if f.credits_max is not None and info.credits_max > f.credits_max:
        return False
    if f.suffixes and info.suffix not in f.suffixes:
        return False
    if f.overflow_from:
        pool = set().union(*[(surplus or {}).get(s, set()) for s in f.overflow_from]) if f.overflow_from else set()
        if cat.rep(info.code) not in pool:
            return False
    return True


def match_selector(sel: Selector, info: CourseInfo, cat: CatalogView, applies=lambda f: True, surplus=None) -> bool:
    inc = any(applies(f) and match_filter(f, info, cat, surplus) for f in sel.include)
    return inc and not any(match_filter(f, info, cat, surplus) for f in sel.exclude)


def bundles_with(sel: Selector, code: str, cat: CatalogView, applies=lambda f: True) -> list[list[str]]:
    """The pool's bundles that contain this course. Taking it helps only together with the rest of one of them."""
    rep = cat.rep(code)
    return [b for f in sel.include if f.bundles and applies(f) for b in f.bundles if any(cat.rep(c) == rep for c in b)]
