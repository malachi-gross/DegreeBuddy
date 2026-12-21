"""Stage 2: extracted text/tables -> candidate course rows. Pure and offline.

Every row carries the evidence it was found with (a grade, a term, credits) so the review screen can tell "you took this" from "this
was just listed". Rows the file only mentions as still needed, as one of several options, failed or withdrawn start unchecked."""
from __future__ import annotations
import re
from dataclasses import dataclass, field
from datetime import date
from degreebuddy.importer.extract import Extracted, Sheet

MAX_ROWS = 800
SEASONS = {"fall": "fall", "fa": "fall", "fl": "fall", "autumn": "fall", "spring": "spring", "sp": "spring", "spr": "spring",
           "summer": "summer", "su": "summer", "sm": "summer", "sum": "summer", "winter": "winter", "wi": "winter", "win": "winter"}
_SEASON_WORD = r"(Fall|Spring|Spr|Summer|Sum|Winter|Win|Autumn)"
_TERM_PATTERNS = [
    re.compile(rf"\b{_SEASON_WORD}(?:\s+(?:Semester|Term|Session|Quarter))?(?:\s+(?:I{{1,2}}|1|2))?\s*,?\s*(?:of\s+)?(20\d\d)\b", re.I),
    re.compile(rf"\b(20\d\d)\s*[-/]?\s*{_SEASON_WORD}\b", re.I),
    re.compile(r"\b(FA|FL|SP|SU|SM|WI)\s*['’]?\s*((?:20)?\d\d)\b"),
    re.compile(r"\b(20\d\d)\s*(FA|SP|SU)\b"),
]
_BANNER = re.compile(r"^(20\d\d)(01|05|08)$")
_BANNER_SEASON = {"01": "spring", "05": "summer", "08": "fall"}

TERM_WORDS = {"FA", "FL", "SP", "SU", "SM", "WI", "FALL", "SPRING", "SUMMER", "WINTER", "TERM", "YEAR", "SEM", "SEMESTER", "AY", "FY", "CY", "SY"}
STOP_SUBJECTS = {"PAGE", "PAGES", "TOTAL", "ROOM", "BLDG", "SECTION", "SEC", "CRN", "ID", "PO", "BOX", "SUITE", "HWY", "ROUTE", "FORM", "ISO", "LEVEL",
                 "GPA", "UNIT", "UNITS", "HOUR", "HOURS", "ITEM", "STEP", "PART", "NO", "VOL", "FIG", "TABLE", "RULE", "GRADE", "CREDIT", "CREDITS", "SSN", "PIN", "UID", "PID"}
CODE_TEXT = re.compile(r"(?<![A-Za-z0-9])([A-Z]{1,10})[ \t]?[-.]?[ \t]?(\d{3,4}[A-Z]?)(?![A-Za-z0-9])")
CODE_CELL = re.compile(r"^\s*([A-Za-z]{1,6})[ \t]?[-.]?[ \t]?(\d{3,4}[A-Za-z]?)\s*$")

PASS_G = r"(?:[ABCD][+-]?|P|S|PS|CR|TR|TC|PASS|TRN|BE|PL|EX|CE)"
FAIL_G = r"(?:F|U|NC|NP|WF|FAIL)"
WITHDRAW_G = r"(?:W|WD|WP|WN|WU|WITHDRAWN)"
PROGRESS_G = r"(?:IP|IN PROGRESS|CURRENT|REG|REGISTERED|ENROLLED)"
INCOMPLETE_G = r"(?:I|INC|INCOMPLETE)"
GRADE_ANY = f"(?:{PASS_G}|{FAIL_G}|{WITHDRAW_G}|{PROGRESS_G}|{INCOMPLETE_G})"
NUM = r"(\d{1,2}(?:\.\d{1,2})?)"
RE_CR_GRADE = re.compile(rf"(?<![\w.]){NUM}\s+({GRADE_ANY})(?![\w+-])")
RE_GRADE_CR = re.compile(rf"(?<![\w])({GRADE_ANY})\s+{NUM}(?![\w.])")
RE_GRADE_LABEL = re.compile(rf"\bGrade\s*[:=]?\s*({GRADE_ANY})(?![\w+-])", re.I)
RE_GRADE_TRAIL = re.compile(rf"(?:^|\s)({GRADE_ANY})\s*$")
RE_CREDITS = re.compile(r"(?<![\w.])(\d{1,2}\.\d{1,2})(?![\w.])")
RE_HEADING = re.compile(r"^\W*(?:Overall Requirement\s+)?(?:Not\s+)?Satisfied\b|^\W*Requirement\s*:", re.I)   # "∆ Satisfied: COMP 210 (C or Higher)": codes here describe a requirement
RE_NEEDS = re.compile(r"still needed|needs?:|remaining|not satisfied|unmet|outstanding|not met|requirements? (?:not|yet)|incomplete requirement|to be completed|select from|choose from", re.I)
RE_DONE = re.compile(r"satisfied|completed courses|courses taken|transfer (?:work|credit|courses)|academic history|course history|work completed|in progress|currently enrolled|registered", re.I)
RE_ALT = re.compile(r"\b(?:or|and/or|either)\b|\bone of\b|\bchoose\b|\bselect\b", re.I)
RE_TRANSFER = re.compile(r"\btransfer(?:red)?\b|\btrans\b|\bTR\b", re.I)
RE_AP = re.compile(r"\bAP\b|advanced placement|\bIB\b|\bCLEP\b|placement|by exam|test credit", re.I)

STATUS_WORDS = {"completed": "completed", "complete": "completed", "done": "completed", "taken": "completed", "passed": "completed", "earned": "completed", "ok": "completed",
                "in progress": "in_progress", "current": "in_progress", "enrolled": "in_progress", "registered": "in_progress", "ip": "in_progress",
                "planned": "planned", "plan": "planned", "future": "planned", "upcoming": "planned", "scheduled": "planned", "proposed": "planned"}


@dataclass
class Row:
    code: str
    term_label: str | None = None
    season: str | None = None
    year: int | None = None
    grade: str | None = None
    credits: float | None = None
    title: str | None = None
    status: str | None = None          # completed | in_progress | planned | failed | withdrawn | None (unknown)
    credit_source: str | None = None   # transfer | ap | None
    include: bool = True
    flags: list[str] = field(default_factory=list)
    source: str = ""
    line: str = ""
    evidence: int = 0                  # 0 code only, 1 credits, 2 grade or term


def norm_code(subject: str, number: str) -> str:
    return f"{subject.upper()} {number.upper()}"


def parse_term(text: str) -> tuple[str, int] | None:
    for i, pat in enumerate(_TERM_PATTERNS):
        m = pat.search(text)
        if not m:
            continue
        a, b = m.group(1), m.group(2)
        season, year = (b, a) if i in (1, 3) else (a, b)
        s = SEASONS.get(season.lower())
        y = int(year) + (2000 if len(year) == 2 else 0)
        if s and 1990 <= y <= 2100:
            return s, y
    m = _BANNER.match(text.strip())
    if m:
        return _BANNER_SEASON[m.group(2)], int(m.group(1))
    return None


def term_label(season: str, year: int) -> str:
    return f"{season.capitalize()} {year}"


def _term_span(season: str, year: int) -> tuple[date, date]:
    return {"fall": (date(year, 8, 1), date(year, 12, 31)), "spring": (date(year, 1, 1), date(year, 5, 15)),
            "summer": (date(year, 5, 16), date(year, 7, 31)), "winter": (date(year, 1, 1), date(year, 1, 31))}[season]


def grade_kind(g: str) -> str:
    u = g.upper()
    for kind, pat in (("progress", PROGRESS_G), ("fail", FAIL_G), ("withdraw", WITHDRAW_G), ("incomplete", INCOMPLETE_G), ("pass", PASS_G)):
        if re.fullmatch(pat, u):
            return kind
    return "pass"


_HEADER_FILLER = {"term", "semester", "session", "quarter", "of", "the", "for", "in", "academic", "year", "courses", "classes", "taken", "plan", "schedule"}


def _is_term_only(line: str) -> bool:
    """A heading that is just a term ("Fall 2026", "Term: Fall 2026 Semester"), not a table row that happens to mention one."""
    if not parse_term(line):
        return False
    rest = _strip_terms(line)
    if CODE_TEXT.search(rest) or re.search(r"\d", rest):
        return False
    words = [w for w in re.findall(r"[A-Za-z]+", rest) if w.lower() not in _HEADER_FILLER]
    return len(words) <= 1


def _strip_terms(line: str) -> str:
    for pat in _TERM_PATTERNS:
        line = pat.sub(" ", line)
    return line


def _valid_code(subject: str, number: str, strict: bool) -> bool:
    s = subject.upper()
    if s in STOP_SUBJECTS:
        return False
    if s in TERM_WORDS and len(number) == 4 and number.startswith(("19", "20")):
        return False
    if strict and len(s) == 1 and not number.isdigit():
        return False
    return True


@dataclass
class _Ctx:
    term: tuple[str, int] | None = None
    needs: bool = False


def _finish(r: Row, today: date) -> Row:
    """Fill in status and default inclusion from the evidence on the row."""
    if r.season and r.year and not r.term_label:
        r.term_label = term_label(r.season, r.year)
    if r.grade:
        k = grade_kind(r.grade)
        if k == "pass":
            r.status = "completed"
        elif k == "progress":
            r.status = "in_progress"
        elif k == "fail":
            r.status, r.include = "failed", False
            r.flags.append("failed")
        elif k == "withdraw":
            r.status, r.include = "withdrawn", False
            r.flags.append("withdrawn")
        else:
            r.status = "in_progress"
            r.flags.append("incomplete")
        if r.grade.upper() in ("TR", "TC", "TRN") and not r.credit_source:
            r.credit_source = "transfer"
        elif r.grade.upper() in ("BE", "PL", "EX", "CE"):
            r.credit_source = "by_exam"
    elif r.status is None and r.season and r.year:
        start, end = _term_span(r.season, r.year)
        r.status = "completed" if today > end else "in_progress" if today >= start else "planned"
    return r


def _line_rows(line: str, ctx: _Ctx, source: str, today: date, strict: bool = True) -> list[Row]:
    """Courses found in one line of text. A line with several codes gets no grade of its own (the columns would be ambiguous)."""
    work = _strip_terms(line)
    ms = [m for m in CODE_TEXT.finditer(work) if _valid_code(m.group(1), m.group(2), strict)]
    if not ms:
        return []
    own = parse_term(line)
    t = own or ctx.term
    heading = bool(RE_HEADING.search(line))
    out: list[Row] = []
    multi = len(ms) > 1
    for i, m in enumerate(ms):
        r = Row(code=norm_code(m.group(1), m.group(2)), source=source, line=line[:160])
        if t:
            r.season, r.year = t
        rest = work[m.end(): ms[i + 1].start() if i + 1 < len(ms) else len(work)]
        if not multi:
            g = RE_CR_GRADE.search(rest)
            if g:
                r.credits, r.grade = float(g.group(1)), g.group(2).upper()
            else:
                g = RE_GRADE_CR.search(rest) or RE_GRADE_LABEL.search(rest) or RE_GRADE_TRAIL.search(rest)
                if g:
                    r.grade = g.group(1).upper()
                    if g.re is RE_GRADE_CR:
                        r.credits = float(g.group(2))
            if r.credits is None:
                c = RE_CREDITS.search(rest)
                if c and 0 < float(c.group(1)) <= 12:
                    r.credits = float(c.group(1))
            ttl = re.split(rf"\s{{2,}}|\s+\d{{1,2}}(?:\.\d+)?(?:\s|$)|\s+(?:{GRADE_ANY})\s*$|\s*[|;(]\s*", rest.strip(" -:|\t"))[0].strip(" -:|\t,")
            if len(ttl) >= 3 and re.search(r"[A-Za-z]{3}", ttl) and not RE_CREDITS.fullmatch(ttl):
                r.title = ttl[:80]
        else:
            r.flags.append("several_on_line")
        if RE_TRANSFER.search(line):
            r.credit_source = "transfer"
        elif RE_AP.search(line):
            r.credit_source = "ap"
        own_term = own is not None                    # a line that names its own term is a course row, not a requirement being described
        r.evidence = 2 if (r.grade or own_term) else 1 if (r.credits or t) else 0
        if heading and not r.grade and not own_term:
            r.evidence = 0
            r.season = r.year = None                  # the term was inherited from somewhere else; this mention says nothing about when
            r.flags.append("requirement_heading")
        if ctx.needs and not r.grade and not own_term:
            r.flags.append("still_needed")
        if RE_ALT.search(line) and not r.grade and not own_term:
            r.flags.append("one_of_several")
        out.append(_finish(r, today))
    return out


def _parse_lines(lines: list[str], source: str, today: date) -> list[Row]:
    ctx, rows = _Ctx(), []
    for line in lines:
        if _is_term_only(line):
            ctx.term, ctx.needs = parse_term(line), False
            continue
        if RE_NEEDS.search(line) and not CODE_TEXT.search(line):
            ctx.needs, ctx.term = True, None
        elif RE_DONE.search(line) and not CODE_TEXT.search(line):
            ctx.needs, ctx.term = False, None
        rows.extend(_line_rows(line, ctx, source, today))
    return rows


# ---- spreadsheets
_HEAD = {
    "code": ("course", "course code", "course id", "code", "class", "course no", "course number", "catalog", "course #", "class number"),
    "subject": ("subject", "subj", "dept", "department", "prefix", "subject code", "discipline"),
    "number": ("number", "nbr", "num", "catalog nbr", "catalog number", "crse", "course num", "no", "cat nbr"),
    "term": ("term", "semester", "session", "quarter", "when", "term taken", "term name"),
    "year": ("year", "academic year", "yr"),
    "grade": ("grade", "final grade", "mark", "grd", "gr", "letter grade", "official grade"),
    "credits": ("credits", "credit", "units", "hours", "cr", "credit hours", "sem hrs", "semester hours", "earned", "credits earned", "hrs"),
    "title": ("title", "course title", "description", "name", "course name", "course description"),
    "status": ("status", "state", "enrollment status", "course status"),
}


def _norm_head(s: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9# ]", " ", s.lower()).split())


def _find_header(rows: list[list[str]]) -> tuple[int, dict[str, int]] | None:
    for i, row in enumerate(rows[:25]):
        cats: dict[str, int] = {}
        for j, cell in enumerate(row):
            h = _norm_head(cell)
            if not h or len(h) > 28:
                continue
            for cat, names in _HEAD.items():
                if h in names and cat not in cats:
                    cats[cat] = j
                    break
        if len(cats) >= 2 and ("code" in cats or ("subject" in cats and "number" in cats)):
            return i, cats
    return None


def _num(s: str) -> float | None:
    try:
        v = float(s.strip())
    except ValueError:
        return None
    return v if 0 < v <= 12 else None


def _parse_headed(sheet: Sheet, hi: int, cols: dict[str, int], source: str, today: date) -> list[Row]:
    def cell(row: list[str], k: str) -> str:
        j = cols.get(k)
        return row[j].strip() if j is not None and j < len(row) else ""
    out: list[Row] = []
    for row in sheet.rows[hi + 1:]:
        code = ""
        c = cell(row, "code")
        if c:
            m = CODE_CELL.match(c) or CODE_TEXT.search(c.upper())
            if m:
                code = norm_code(m.group(1), m.group(2))
        if not code and "subject" in cols and "number" in cols:
            s, n = cell(row, "subject"), cell(row, "number")
            if re.fullmatch(r"[A-Za-z]{1,6}", s) and re.fullmatch(r"\d{3,4}[A-Za-z]?", n):
                code = norm_code(s, n)
        if not code:
            continue
        r = Row(code=code, source=source, line=" | ".join(x for x in row if x)[:160])
        t = parse_term(cell(row, "term") + " " + cell(row, "year")) or parse_term(cell(row, "term"))
        if not t and cell(row, "term"):
            for part in row:
                t = t or parse_term(part)
        if t:
            r.season, r.year = t
        g = cell(row, "grade").upper()
        if g and re.fullmatch(GRADE_ANY, g):
            r.grade = g
        r.credits = _num(cell(row, "credits"))
        ttl = cell(row, "title")
        if ttl and not CODE_CELL.match(ttl):
            r.title = ttl[:80]
        st = cell(row, "status").lower()
        if st:
            r.status = next((v for k, v in STATUS_WORDS.items() if st.startswith(k)), None)
            if re.search(r"transfer", st):
                r.credit_source = "transfer"
        if RE_TRANSFER.search(r.line):
            r.credit_source = r.credit_source or "transfer"
        elif RE_AP.search(r.line):
            r.credit_source = "ap"
        r.evidence = 2 if (r.grade or t) else 1 if r.credits else 0
        out.append(_finish(r, today))
    return out


def _parse_grid(sheet: Sheet, source: str, today: date) -> list[Row]:
    """No header row: terms as section rows, or as column headings with courses underneath, codes anywhere."""
    ctx = _Ctx(term=parse_term(sheet.name))
    col_terms: dict[int, tuple[str, int]] = {}
    out: list[Row] = []
    for row in sheet.rows:
        cells = [(j, c) for j, c in enumerate(row) if c]
        terms = [(j, parse_term(c)) for j, c in cells if parse_term(c) and not CODE_TEXT.search(_strip_terms(c))]
        has_code = any(CODE_TEXT.search(c) for _, c in cells)
        if terms and not has_code:
            if len(terms) >= 2:
                col_terms = {j: t for j, t in terms if t}
            else:
                ctx.term, col_terms = terms[0][1], {}
            continue
        coded = [(j, c) for j, c in cells if CODE_TEXT.search(c)]
        if len(coded) >= 2:                                   # a grid row: each cell is its own course
            for j, c in coded:
                sub = _Ctx(term=col_terms.get(j) or ctx.term, needs=ctx.needs)
                out.extend(_line_rows(c, sub, source, today))
        elif coded:
            sub = _Ctx(term=col_terms.get(coded[0][0]) or ctx.term, needs=ctx.needs)
            out.extend(_line_rows("  ".join(c for _, c in cells), sub, source, today))
        else:
            text = " ".join(c for _, c in cells)
            if RE_NEEDS.search(text):
                ctx.needs = True
            elif RE_DONE.search(text):
                ctx.needs = False
    return out


def _parse_sheet(sheet: Sheet, source: str, today: date) -> list[Row]:
    h = _find_header(sheet.rows)
    if h:
        rows = _parse_headed(sheet, h[0], h[1], source, today)
        if rows:
            return rows
    return _parse_grid(sheet, source, today)


# ---- assembly
_RANK = {"completed": 4, "in_progress": 3, "planned": 2, None: 1, "withdrawn": 0, "failed": 0}


def _merge(rows: list[Row]) -> list[Row]:
    """One row per course: prefer a completed or current one over a plan, and the one with most evidence. A course seen again (a retake) is noted."""
    best: dict[str, Row] = {}
    seen: dict[str, int] = {}
    for r in rows:
        seen[r.code] = seen.get(r.code, 0) + 1
        cur = best.get(r.code)
        if cur is None or (_RANK[r.status], r.evidence) > (_RANK[cur.status], cur.evidence):
            best[r.code] = r
    for code, r in best.items():
        if seen[code] > 1 and any(x.code == code and x.status in ("failed", "withdrawn") for x in rows) and r.status in ("completed", "in_progress"):
            r.flags.append("retaken")
    return list(best.values())


def parse(files: list[Extracted], today: date | None = None) -> list[Row]:
    today = today or date.today()
    all_rows: list[Row] = []
    for f in files:
        rows: list[Row] = []
        if f.sheets:
            for sh in f.sheets:
                rows.extend(_parse_sheet(sh, f.name, today))
        if f.lines:
            rows.extend(_parse_lines(f.lines, f.name, today))
        # a file that shows grades or terms is an audit/transcript: bare code mentions in it are requirements, not courses taken
        if any(r.evidence == 2 for r in rows):
            for r in rows:
                if r.evidence == 0 and "still_needed" not in r.flags and "requirement_heading" not in r.flags:
                    r.flags.append("no_grade_or_term")
        for r in rows:
            if {"still_needed", "one_of_several", "no_grade_or_term", "requirement_heading"} & set(r.flags):
                r.include = False
        all_rows.extend(rows)
    merged = _merge(all_rows)
    return merged[:MAX_ROWS]
