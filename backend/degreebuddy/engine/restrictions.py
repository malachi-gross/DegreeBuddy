"""What a course's own catalog text says about who can take it and how often. Requisites are machine-read elsewhere; these facts sit in the
description or the repeat rules, where a student sees them and a plan must respect them. The wording is common to US catalogs, not one school's."""
from __future__ import annotations
import re

_WHO = r"(?:instructor|department|director|dean|school|program|chair|advis[eo]r|faculty|curriculum)"
_ASK = r"(?:permission|consent|approval)"
# Unconditional only: "Permission of the instructor for nonmajors" or "or permission of the instructor" leaves the course open to others.
_PERMISSION = (
    re.compile(rf"^(?:requires? |by )?{_ASK} (?:of|from|by) (?:the |an? |your )?[\w' ]*{_WHO}s?(?: of [\w' ]+?)?(?: (?:is )?required)?(?: for (?:this course|enrollment|registration))?$", re.I),
    re.compile(rf"^(?:the )?{_WHO}(?:'s)? {_ASK}(?: is)? required$", re.I),
    re.compile(rf"^(?:this (?:course|class) |enrollment )?requires (?:the )?{_ASK} (?:of|from) (?:the )?[\w' ]*{_WHO}s?$", re.I),
)
_EXAM = re.compile(r"\bcredit (?:is |may be )?(?:awarded|granted|given) (?:only )?(?:on the basis of|based on|by|for|through)[^.]*\bexam|\bawarded as (?:placement|by-exam|exam) credit", re.I)
_GROUP = (
    re.compile(r"\b(?:course|class|workshop|seminar) (?:is )?(?:open only to|only open to|restricted to|limited to|reserved for|intended only for) (?!sophomores|juniors|seniors|undergraduates|upper|first-year|\d)[^.]+", re.I),
    re.compile(r"^(?:open only to|restricted to|enrollment (?:is )?(?:restricted|limited|reserved) (?:to|for)|graduate students only)(?! (?:sophomores|juniors|seniors|undergraduates|upper|first-year|\d))[^.]*", re.I),
    re.compile(r"\bmade for students with special needs[^.]*|^required of [A-Z][^.]*(?:scholars|fellows)[^.]*"),
    re.compile(r"^required of [^.]*\b(?:scholars|fellows)\b[^.]*", re.I),
)


def restriction(description: str | None) -> tuple[str, str] | None:
    """(kind, the catalog's sentence) when an ordinary student cannot simply enroll: "exam" (credit only, never taught), "permission"
    (someone must let you in) or "group" (kept for certain students). None when nothing says so."""
    text = re.sub(r"\s+", " ", (description or "").replace("’", "'")).strip()
    if not text:
        return None
    if m := _EXAM.search(text):
        if not re.search(r"\b(?:lecture|laboratory|class) hours\b", text, re.I):
            return "exam", m.group(0).strip()
    for sentence in (x.strip(" .") for x in re.split(r"(?<=[.;])\s+", text)):
        if any(p.match(sentence) for p in _PERMISSION):
            return "permission", sentence
        if any(p.search(sentence) for p in _GROUP):
            return "group", sentence
    return None


WHY = {"exam": "is credit for an exam score, not a course you can register for", "permission": "needs permission to enroll", "group": "is kept for certain students"}


def repeat_limit(repeat_rules: str | None, credits_min: float) -> int | None:
    """How many times a repeatable course can count ("6 total credits. 4 total completions." at 3 credits: twice). None if no limit is stated."""
    text = repeat_rules or ""
    out = []
    if m := re.search(r"(\d+) total completions?", text, re.I):
        out.append(int(m.group(1)))
    if (m := re.search(r"(\d+(?:\.\d+)?) total credits?", text, re.I)) and credits_min:
        out.append(int(float(m.group(1)) // credits_min))
    return max(1, min(out)) if out else None
