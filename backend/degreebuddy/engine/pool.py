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


def match_filter(f: Filter, info: CourseInfo, cat: CatalogView, surplus: dict[str, set[str]] | None = None) -> bool:
    if filter_is_unmatchable(f, cat):
        return False
    if f.codes and not any(cat.eq(c) & {info.code} or info.code in cat.eq(c) for c in f.codes):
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
