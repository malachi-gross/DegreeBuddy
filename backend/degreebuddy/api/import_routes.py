"""Course import endpoint. A student drops spreadsheets, PDFs or text; we return candidate courses matched against the catalog for
review. Files are read in memory and never stored or logged. Works signed out (the planner does), so it is rate limited by IP."""
from __future__ import annotations
import threading
import time
from collections import defaultdict, deque
from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session
from degreebuddy.api.student_routes import servable
from degreebuddy.core.env import env
from degreebuddy.db.models import CatalogEdition, Course, CourseAlias
from degreebuddy.importer import ImportProblem, extract, parse
from degreebuddy.importer.extract import MAX_BYTES

PER_HOUR = int(env("DEGREEBUDDY_IMPORT_PER_HOUR", "30") or 30)
MAX_FILES = 5


def _match(s: Session, edition_id: int, codes: list[str]) -> dict[str, tuple[Course, str | None]]:
    """code -> (course, matched_as). Tries the code, a cross-listed or retired alias, then the code without a trailing letter."""
    want = set(codes) | {c[:-1] for c in codes if c[-1:].isalpha()}
    courses = {c.code: c for c in s.query(Course).filter(Course.edition_id == edition_id, Course.code.in_(want))}
    aliases = {a.code: a.course for a in s.query(CourseAlias).filter(CourseAlias.edition_id == edition_id, CourseAlias.code.in_(want))}
    out: dict[str, tuple[Course, str | None]] = {}
    for code in codes:
        for cand in ([code] + ([code[:-1]] if code[-1:].isalpha() else [])):
            c = courses.get(cand) or aliases.get(cand)
            if c is not None:
                out[code] = (c, None if c.code == code else c.code)
                break
    return out


def build_router(db) -> APIRouter:
    r = APIRouter()
    hits: dict[str, deque] = defaultdict(deque)
    lock = threading.Lock()

    @r.post("/editions/{edition_id}/import")
    async def import_courses(edition_id: int, request: Request, files: list[UploadFile], s: Session = Depends(db)):
        ed = s.get(CatalogEdition, edition_id)
        if ed is None or not servable(ed):
            raise HTTPException(404, "edition not found")
        if not files:
            raise HTTPException(422, "no file was sent")
        if len(files) > MAX_FILES:
            raise HTTPException(422, f"Drop at most {MAX_FILES} files at a time.")
        ip = request.client.host if request.client else "?"
        now = time.time()
        with lock:
            q = hits[ip]
            while q and q[0] < now - 3600:
                q.popleft()
            if len(q) >= PER_HOUR:
                raise HTTPException(429, "You have imported a lot of files this hour. Try again a little later.")
            q.append(now)
        extracted, notes = [], []
        for f in files:
            name = f.filename or "file"
            data = await f.read(MAX_BYTES + 1)
            try:
                extracted.append(extract(name, data))
                notes.append({"name": name, "ok": True, "message": None})
            except ImportProblem as e:
                notes.append({"name": name, "ok": False, "code": e.code, "message": e.message})
        rows = parse(extracted)
        matched = _match(s, edition_id, [x.code for x in rows])
        out = []
        for i, x in enumerate(rows):
            m = matched.get(x.code)
            flags = list(x.flags)
            if m is None:
                flags.append("not_in_catalog")
            elif m[1]:
                flags.append("matched_as")
            out.append({
                "id": i, "code": m[0].code if m else x.code, "as_written": x.code,
                "match": m and {"code": m[0].code, "title": m[0].title, "credits": m[0].credits_min},
                "title": (m[0].title if m else x.title), "term": {"season": x.season, "year": x.year, "label": x.term_label} if x.season else None,
                "grade": x.grade, "credits": x.credits, "status": x.status, "credit_source": x.credit_source,
                "include": bool(x.include and m is not None), "flags": flags, "source": x.source, "line": x.line,
            })
        for n in notes:
            n["rows"] = sum(1 for x in rows if x.source == n["name"])
            if n["ok"] and n["rows"] == 0:
                n["message"] = "No course codes were found in this file."
        return {"files": notes, "rows": out}

    return r
