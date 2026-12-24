"""Parsing for the CourseLeaf catalog platform (used by many universities).

Everything here is platform-level: it knows CourseLeaf's HTML, not any
university's rules. Schools plug in via their adapter, which decides what
the extra `detail-*` fields mean.
"""
from __future__ import annotations
import re
from bs4 import BeautifulSoup, Tag

_WS = re.compile(r"\s+")


def clean(s: str) -> str:
    return _WS.sub(" ", s.replace("\xa0", " ")).strip()


def expand_codes(code: str) -> list[str]:
    """Expand CourseLeaf cross-list notation: 'AMST/ENGL/POLI 248/WGST 249' -> 4 codes."""
    out, pending = [], []
    for tok in (t.strip() for t in code.split("/")):
        m = re.fullmatch(r"([A-Z]{1,5})(?:\s+(\d{2,3}[A-Z]{0,2}))?", tok)
        if not m:
            return [code]  # unrecognised shape: leave untouched, never guess
        if m.group(2):
            out += [f"{sj} {m.group(2)}" for sj in pending + [m.group(1)]]
            pending = []
        else:
            pending.append(m.group(1))
    return out if out and not pending else [code]


def parse_credits(text: str) -> tuple[float, float]:
    nums = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", text)]
    if not nums:
        return (0.0, 0.0)
    return (min(nums), max(nums))


_REQ_PARA = re.compile(r"^(pre-?requisites?|co-?requisites?|restrictions?)\b", re.I)


def _field(block: Tag, name: str) -> Tag | None:
    return block.select_one(f"span.detail-{name}")


def _field_text(block: Tag, name: str) -> str | None:
    el = _field(block, name)
    if el is None:
        return None
    label = el.select_one("span.label")
    full = clean(el.get_text(" "))
    if label:
        full = full.replace(clean(label.get_text(" ")), "", 1).strip()
    return full or None


def _linked_codes(el: Tag | None) -> list[str]:
    """Course links carry the full code in `title`, even when the visible text is a bare number."""
    if el is None:
        return []
    out = []
    for a in el.select("a.bubblelink"):
        t = clean(a.get("title", ""))
        if t and t not in out:
            out.append(t)
    return out


def parse_courseblocks(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "lxml")
    out = []
    for b in soup.select("div.courseblock"):
        # field names differ between CourseLeaf sites (UNC: detail-code / detail-hours; NC State: detail-coursecode / detail-hours_html)
        code_el = _field(b, "code") or _field(b, "coursecode")
        title_el, hours_el = _field(b, "title"), _field(b, "hours") or _field(b, "hours_html")
        if not code_el:
            continue
        desc = b.select_one("p.courseblockextra")
        req_el = _field(b, "requisites")
        paras = [(p, clean(p.get_text(" "))) for p in b.select("p.courseblockextra")]
        req_text, req_codes = _field_text(b, "requisites") or "", _linked_codes(req_el)
        if req_el is None:   # sites that print requisites as plain paragraphs ("Prerequisite: ...", "Co-requisite: ...", "Restriction: ...")
            reqs = [(p, t) for p, t in paras if _REQ_PARA.match(t)]
            req_text = " ".join(t for _, t in reqs)
            req_codes = list(dict.fromkeys(c for p, _ in reqs for c in _linked_codes(p)))
        known = {"code", "coursecode", "hours_html", "title", "hours", "requisites", "grading_status", "repeat_rules", "same_as", "rules___requirements"}
        extras = {}
        for span in b.select("span.text"):
            for c in span.get("class", []):
                if c.startswith("detail-"):
                    n = c[len("detail-"):]
                    if n not in known and n != "idea_code":
                        extras[n] = _field_text(b, n) or ""
        out.append({
            "code": clean(code_el.get_text()).rstrip("."),
            "title": clean(title_el.get_text()).rstrip(".") if title_el else "",
            "hours": clean(hours_el.get_text()) if hours_el else "",
            "description": clean(desc.get_text(" ")) if desc else "",
            "requisites_text": req_text,
            "requisites_codes": req_codes,
            "paragraphs": [t for _, t in paras],
            "emphasis": [clean(e.get_text(" ")) for e in b.select("p.courseblockextra em")],
            "grading": _field_text(b, "grading_status"),
            "repeat_rules": _field_text(b, "repeat_rules"),
            "same_as": _linked_codes(_field(b, "same_as")) or ([_field_text(b, "same_as")] if _field_text(b, "same_as") else []),
            "extras": extras,
        })
    return out


def cell_courses(code_td: Tag | None) -> tuple[Tag | None, dict]:
    """The first course link of a table's code cell, and what else the cell says. "CHEM 102 & 102L" is two links in one cell and both courses
    are required: the others come back as {"with_codes": [["CHEM 102L"]]}, one list per extra course (its codes across cross-listings)."""
    links = code_td.select("a.bubblelink") if code_td else []
    if not links:
        return None, {}
    full = lambda a: clean(a.get("title", a.get_text()))
    more = list(dict.fromkeys(full(a) for a in links[1:] if full(a) != full(links[0])))
    return links[0], {"with_codes": [expand_codes(c) for c in more]} if more and "&" in code_td.get_text() else {}


def parse_courselist(html: str) -> dict:
    """Requirement table (table.sc_courselist) + footnotes + sample plan grid."""
    soup = BeautifulSoup(html, "lxml")
    name_el = soup.select_one("h1.page-title") or soup.find("h1")
    rows = []
    table = soup.select_one("table.sc_courselist")
    if table:
        for tr in table.select("tbody tr"):
            cls = tr.get("class", [])
            tds = tr.find_all("td")
            if "areaheader" in cls:
                rows.append({"kind": "header", "text": clean(tr.get_text(" "))})
                continue
            code_td = tr.select_one("td.codecol")
            link, more = cell_courses(code_td)
            sups = [clean(s.get_text()) for s in tr.select("sup")]
            hours = clean(tds[-1].get_text()) if tds and "hourscol" in (tds[-1].get("class") or []) else None
            title_td = tds[1] if len(tds) > 1 else None
            if link:
                title = clean(title_td.get_text(" ")) if title_td else ""
                for s in sups:
                    title = re.sub(rf"\s*{re.escape(s)}\s*$", "", title)
                rows.append({"kind": "or_course" if "orclass" in cls else "course", "code": clean(link.get("title", link.get_text())), "codes": expand_codes(clean(link.get("title", link.get_text()))), "title": title, "credits": hours, "footnotes": [x for x in sups if x], **more})
            else:
                text = clean(tr.get_text(" "))
                if text:
                    rows.append({"kind": "comment", "text": text, "credits": hours})
    notes = [clean(li.get_text(" ")) for li in soup.select("div.sc_footnotes li, ol.sc_footnotes li, div#footnotes li")]
    plan = []
    grid = soup.select_one("table.sc_plangrid")
    if grid:
        cur = None
        for tr in grid.select("tr"):
            cls = tr.get("class", [])
            if "plangridyear" in cls or "plangridterm" in cls:
                cur = {"term": clean(tr.get_text(" ")), "items": []}
                plan.append(cur)
            elif cur is not None:
                cells = [clean(td.get_text(" ")) for td in tr.find_all("td")]
                if any(cells):
                    cur["items"].append(cells)
    intro = soup.select_one("#requirementstextcontainer")
    intro_text = ""
    if intro:
        first = intro.find(["p", "ul"])
        intro_text = clean(intro.get_text(" "))[:1500]
    return {"name": clean(name_el.get_text()) if name_el else "", "rows": rows, "footnotes": notes, "sample_plan": plan, "intro_text": intro_text}


def table_rows(table: Tag) -> list[dict]:
    rows = []
    for tr in table.select("tbody tr"):
        cls = tr.get("class", [])
        tds = tr.find_all("td")
        if "areaheader" in cls:
            rows.append({"kind": "header", "text": clean(tr.get_text(" "))})
            continue
        code_td = tr.select_one("td.codecol")
        link, more = cell_courses(code_td)
        sups = [clean(x.get_text()) for x in tr.select("sup")]
        hours = clean(tds[-1].get_text()) if tds and "hourscol" in (tds[-1].get("class") or []) else None
        if link:
            title_td = tds[1] if len(tds) > 1 else None
            title = clean(title_td.get_text(" ")) if title_td else ""
            for sp in sups:
                title = re.sub(rf"\s*{re.escape(sp)}\s*$", "", title)
            full = clean(link.get("title", link.get_text()))
            rows.append({"kind": "or_course" if "orclass" in cls else "course", "codes": expand_codes(full), "title": title, "credits": hours or None, "footnotes": [x for x in sups if x], **more})
        else:
            text = clean(tr.get_text(" "))
            if text:
                rows.append({"kind": "comment", "text": text, "credits": hours or None})
    return rows


_CODES = re.compile(r"[A-Z]{1,5}(?:/[A-Z]{1,5})* \d{3}[A-Z]{0,2}(?:/\d{3}[A-Z]{0,2})*")


def same_course(code: str) -> list[str]:
    """'CE 476/576' (one course at two levels) -> ['CE 476', 'CE 576']; other shapes as in expand_codes."""
    subject, _, numbers = code.partition(" ")
    if "/" in numbers and "/" not in subject and re.fullmatch(r"\d{3}[A-Z]{0,2}(/\d{3}[A-Z]{0,2})+", numbers):
        return [f"{subject} {n}" for n in numbers.split("/")]
    return expand_codes(code)


def plan_rows(table: Tag) -> list[dict]:
    """A semester grid ("Plan of Study Grid") as rows, for schools that print their required courses only there. Row kinds: header (a year),
    term, course, comment ("Technical Elective", "Select one of the following:"), total. A cell "A or B" adds `or_codes`, "A & B" adds
    `with_codes`; `indent` marks the options under a "Select one" row."""
    rows: list[dict] = []
    for tr in table.select("tr"):
        cls = tr.get("class", [])
        text = clean(tr.get_text(" "))
        if "plangridyear" in cls:
            rows.append({"kind": "header", "text": re.sub(r"\s*Hours$", "", text)}); continue
        if "plangridterm" in cls:
            rows.append({"kind": "term", "text": re.sub(r"\s*Hours$", "", text)}); continue
        tds = tr.find_all("td")
        if "plangridsum" in cls or not tds:
            continue
        hours = clean(tds[-1].get_text()) if "hourscol" in (tds[-1].get("class") or []) else ""
        if "plangridtotal" in cls:
            rows.append({"kind": "total", "credits": hours or None}); continue
        code_td = tr.select_one("td.codecol") or tds[0]
        sups = [n for s in tr.select("sup") for n in re.split(r"[,\s]+", clean(s.get_text())) if n]
        for s in code_td.select("sup"):
            s.extract()
        cell = clean(code_td.get_text(" "))
        base = {"credits": hours or None, "footnotes": sups, "indent": code_td.select_one(".blockindent") is not None}
        # read from the text, not the links: a course that left the catalog is printed without one ("CE 215 or MAE 208")
        codes = [same_course(c) for c in dict.fromkeys(_CODES.findall(cell))]
        if codes and not re.sub(r"\bor\b|[&,\s]", "", _CODES.sub("", cell)):
            row = {"kind": "course", "codes": codes[0], **base}
            if codes[1:]:
                row["with_codes" if "&" in cell else "or_codes"] = codes[1:]
            rows.append(row)
        elif cell:
            rows.append({"kind": "comment", "text": cell, **({"mentions": [c[0] for c in codes]} if codes else {}), **base})
    return rows


def parse_requirement_blocks(html: str, container: str = "#requirementstextcontainer", grids: bool = False) -> list[dict]:
    """Ordered blocks from the requirements tab: heading / text / table / footnotes. With `grids`, a semester grid inside the tab becomes a
    "plan" block (see plan_rows); elsewhere a grid is only a suggested order and is left to the sample plan.

    Nothing is interpreted here. Order and nesting are preserved so a downstream
    parser (LLM or rules) sees the page the way a student would read it.
    """
    soup = BeautifulSoup(html, "lxml")
    root = soup.select_one(container) or soup.select_one("#textcontainer")
    blocks: list[dict] = []
    if root is None:
        return blocks

    def walk(el: Tag):
        for ch in el.children:
            if not isinstance(ch, Tag):
                continue
            cls = ch.get("class", [])
            if ch.name in ("h1", "h2", "h3", "h4", "h5"):
                blocks.append({"kind": "heading", "level": int(ch.name[1]), "text": clean(ch.get_text(" "))})
            elif ch.name == "table" and "sc_courselist" in cls:
                blocks.append({"kind": "table", "rows": table_rows(ch)})
            elif "sc_footnotes" in cls:
                if ch.name == "dl":
                    items = [clean(x.get_text(" ")) for x in ch.find_all(["dt", "dd"])]
                else:
                    items = [clean(tr.get_text(" ")) for tr in ch.find_all("tr")]
                items = [i for i in items if i]
                if items:
                    blocks.append({"kind": "footnotes", "items": items})
            elif "sc_plangrid" in cls:
                if grids:
                    blocks.append({"kind": "plan", "rows": plan_rows(ch)})
            elif ch.name in ("p", "ul", "ol"):
                t = clean(ch.get_text(" "))
                if t:
                    blocks.append({"kind": "text", "text": t})
            elif ch.name == "table":
                continue
            else:
                walk(ch)

    walk(root)
    return blocks
