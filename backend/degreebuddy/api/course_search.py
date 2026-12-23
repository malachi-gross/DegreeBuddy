"""Catalog search: turns what a student types into a WHERE clause and an ORDER BY.

Best first: the exact course code, codes starting with the query, courses with that number, titles containing every word,
titles containing every word inside a longer one ("calculus" in "Precalculus"), then descriptions containing every word.
The regular expressions use only syntax that Postgres and SQLite (which runs them through Python's re) both understand.
"""
from __future__ import annotations
import re
from sqlalchemy import and_, case, false, func, or_
from degreebuddy.db.models import Course

# What students say -> words (or beginnings of words) that catalogs use. Nothing here may depend on one school; names that do
# (a school whose third calculus course is not called "Calculus III") go in that school's pack, SchoolConfig.search_nicknames.
NICKNAMES = {
    "calc": "calculus", "precalc": "precalculus", "pre calc": "precalculus", "stat": "statistic", "stats": "statistic", "prob": "probability",
    "lin alg": "linear algebra", "linalg": "linear algebra", "diff eq": "differential equation", "diffeq": "differential equation",
    "diff eqs": "differential equation", "diffy q": "differential equation",
    "orgo": "organic chemistry", "ochem": "organic chemistry", "o chem": "organic chemistry", "pchem": "physical chemistry", "p chem": "physical chemistry",
    "gen chem": "general chemistry", "gen bio": "general biology", "bio": "biology", "a p": "anatomy physiology",
    "psych": "psychology", "introduction": "intro", "introductory": "intro", "soc": "sociology", "econ": "econom", "lit": "litera", "womens": "women",
    "poli sci": "political science", "polisci": "political science", "comp sci": "computer science", "compsci": "computer science", "cs": "computer science",
}
ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8"}
NUMERAL = {digit: roman for roman, digit in ROMAN.items()}
FILLER = {"a", "an", "and", "for", "in", "of", "on", "the", "to", "with"}
MAX_WORDS = 12


def _replace_phrases(words: list[str], table: dict[str, str]) -> list[str]:
    """Swap every run of words found in the table for its expansion, longest run first."""
    longest = max((len(k.split()) for k in table), default=0)
    out, i = [], 0
    while i < len(words):
        for n in range(min(longest, len(words) - i), 0, -1):
            hit = table.get(" ".join(words[i:i + n]))
            if hit is not None:
                out += hit.split()
                i += n
                break
        else:
            out.append(words[i])
            i += 1
    return out


def search_words(q: str, school_nicknames: dict[str, str] | None = None) -> list[str]:
    """The words a course must contain: lower case, nicknames expanded, roman numerals as digits, filler words dropped."""
    q = re.sub(r"\b([a-z]{2,})(\d{2,3}[a-z]{0,3})\b", r"\1 \2", q.lower())      # "comp550" is "comp 550"
    words = [ROMAN.get(w, w) for w in re.findall(r"[^\W_]+", q)]
    words = _replace_phrases(words, NICKNAMES)
    words = [w for w in words if w not in FILLER] or words
    return list(dict.fromkeys(_replace_phrases(words, school_nicknames or {})))[:MAX_WORDS]


def _word_pattern(word: str) -> str:
    """The word at the start of a word in the text; numerals (either form) and single letters only as whole words.
    Words hold letters and digits only (see search_words), so nothing needs escaping."""
    if word in NUMERAL:
        return f"(^|[^a-z0-9])({word}|{NUMERAL[word]})([^a-z0-9]|$)"
    return f"(^|[^a-z0-9]){word}" + ("([^a-z0-9]|$)" if len(word) == 1 else "")


def _subjects_in(words: list[str]) -> list[str]:
    """Subject codes that abbreviate one of the words: PSY and PSYC for "psychology", CH and CHEM for "chemistry"."""
    return sorted({w[:n].upper() for w in words if w.isalpha() for n in range(2, min(len(w), 10) + 1)})


def course_search(q: str, school_nicknames: dict[str, str] | None = None):
    """(condition, order_by columns) for a non-blank query."""
    # a course code matches with or without the space, hyphen or case: "comp550", "COMP-550" and "comp 550" all find COMP 550
    squashed = "".join(ch for ch in q.upper() if ch.isalnum() or ch == "&")
    words = search_words(q, school_nicknames)
    if not squashed or not words:
        return false(), [Course.code]
    code = func.replace(func.replace(func.upper(Course.code), " ", ""), "-", "")
    title, description = func.lower(Course.title), func.lower(Course.description)
    has_number = any(w.isdigit() and len(w) > 1 for w in words)

    def in_code(word: str) -> list:
        """With a course number in the query, words may also name the course's code: "english 105" is ENGL 105."""
        if not has_number:
            return []
        if word[0].isdigit():
            return [Course.number.ilike(f"{word}%")] if len(word) > 1 else []
        return [Course.subject.in_(_subjects_in([word]))]

    in_title = {w: or_(title.regexp_match(_word_pattern(w)), *in_code(w)) for w in words}
    inside_title = [or_(in_title[w], title.contains(w)) if len(w) >= 4 else in_title[w] for w in words]
    # the text only: "comp 550" should find courses that mention COMP 550, not BUSI 550 because it mentions computers
    anywhere = [or_(title.regexp_match(_word_pattern(w)), description.regexp_match(_word_pattern(w))) for w in words]
    tiers = [code == squashed, code.like(f"{squashed}%")]
    if squashed[0].isdigit():                              # "110": every course with that number
        tiers.append(func.upper(Course.number).like(f"{squashed}%"))
    tiers += [and_(*in_title.values()), and_(*inside_title), and_(*anywhere)]
    rank = case(*[(tier, n) for n, tier in enumerate(tiers)], else_=len(tiers))
    by_code = code.like(f"{squashed}%")                    # these stay in code order; only the department named goes first (BIOL before BIOC for "bio")
    # the words side by side, as typed; with a numeral it would prefer "Calculus I" to "... of One Variable I", which mean the same
    as_typed = [case((by_code, 0), (Course.title.icontains(" ".join(q.split()), autoescape=True), 0), else_=1)] if not any(w in NUMERAL for w in words) else []
    home_subject = case((Course.subject.in_(_subjects_in(words)), 0), else_=1)   # Psychology's own courses before other departments'
    hundreds = func.substr(Course.number, 1, 1)            # introductory courses before graduate ones; odd numbers (".026A") last
    level = case((by_code, ""), (hundreds.between("0", "9"), hundreds), else_="99")
    return or_(*tiers), [rank, *as_typed, home_subject, level, Course.code]
