"""Stage 1: bytes -> text lines and/or tables. Pure; raises ImportProblem with a message a student can act on."""
from __future__ import annotations
import csv
import io
import zipfile
from dataclasses import dataclass, field

MAX_BYTES = 10 * 1024 * 1024
MAX_PDF_PAGES = 60
MAX_SHEET_ROWS = 3000


class ImportProblem(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


@dataclass
class Sheet:
    name: str
    rows: list[list[str]]


@dataclass
class Extracted:
    name: str
    kind: str                                   # pdf | xlsx | csv | docx | text
    lines: list[str] = field(default_factory=list)
    sheets: list[Sheet] = field(default_factory=list)


def _decode(data: bytes) -> str:
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", errors="replace")
    for enc in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1", errors="replace")


def _cell(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v)) if abs(v) >= 100 else f"{v:.1f}"
    if hasattr(v, "strftime"):
        return v.strftime("%Y-%m-%d")
    return " ".join(str(v).split())


def _from_csv(name: str, text: str, delimiter: str | None = None) -> Extracted:
    sample = text[:8192]
    if delimiter is None:
        try:
            delimiter = csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
        except csv.Error:
            delimiter = ","
    rows = [[_cell(c) for c in r] for r in csv.reader(io.StringIO(text), delimiter=delimiter)][:MAX_SHEET_ROWS]
    return Extracted(name, "csv", sheets=[Sheet(name, [r for r in rows if any(r)])])


def _looks_tabular(text: str) -> bool:
    lines = [ln for ln in text.splitlines()[:30] if ln.strip()]
    if len(lines) < 3:
        return False
    for d in (",", "\t", ";", "|"):
        counts = [ln.count(d) for ln in lines]
        if min(counts) >= 1 and max(counts) - min(counts) <= 1:
            return True
    return False


def _xlsx(name: str, data: bytes) -> Extracted:
    from openpyxl import load_workbook
    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as e:
        raise ImportProblem("unreadable", "That spreadsheet could not be opened. Is it password protected or damaged?") from e
    sheets = []
    for ws in wb.worksheets:
        rows = []
        for row in ws.iter_rows(values_only=True):
            cells = [_cell(c) for c in row]
            if any(cells):
                rows.append(cells)
            if len(rows) >= MAX_SHEET_ROWS:
                break
        if rows:
            sheets.append(Sheet(ws.title, rows))
    return Extracted(name, "xlsx", sheets=sheets)


def _docx(name: str, data: bytes) -> Extracted:
    import docx
    try:
        d = docx.Document(io.BytesIO(data))
    except Exception as e:
        raise ImportProblem("unreadable", "That Word document could not be opened.") from e
    lines = [p.text.strip() for p in d.paragraphs if p.text.strip()]
    sheets = []
    for i, t in enumerate(d.tables):
        rows = [[" ".join(c.text.split()) for c in r.cells] for r in t.rows]
        rows = [r for r in rows if any(r)]
        if rows:
            sheets.append(Sheet(f"Table {i + 1}", rows))
    return Extracted(name, "docx", lines=lines, sheets=sheets)


def _gutter(page) -> float | None:
    """x of an empty vertical strip near the middle of the page, if the page is laid out in two columns (audits often are)."""
    words = page.extract_words(x_tolerance=2, y_tolerance=3)
    if len(words) < 80:
        return None
    w = int(page.width)
    cov = [0] * (w + 2)
    for wd in words:
        for x in range(max(0, int(wd["x0"])), min(w, int(wd["x1"])) + 1):
            cov[x] += 1
    thr = max(3, int(len(words) * 0.02))
    lo, hi = int(w * 0.35), int(w * 0.65)
    best, run = None, None
    for x in range(lo, hi + 1):
        if cov[x] <= thr:
            run = (run[0], x) if run else (x, x)
        else:
            if run and run[1] - run[0] >= 8 and (best is None or run[1] - run[0] > best[1] - best[0]):
                best = run
            run = None
    if run and run[1] - run[0] >= 8 and (best is None or run[1] - run[0] > best[1] - best[0]):
        best = run
    if best is None:
        return None
    mid = (best[0] + best[1]) / 2
    left = sum(1 for wd in words if wd["x1"] <= mid)
    right = sum(1 for wd in words if wd["x0"] >= mid)
    return mid if left >= 25 and right >= 25 else None


def _page_lines(page) -> list[str]:
    mid = _gutter(page)
    parts = [page] if mid is None else [page.within_bbox((0, 0, mid, page.height)), page.within_bbox((mid, 0, page.width, page.height))]
    out: list[str] = []
    for part in parts:
        text = part.extract_text(x_tolerance=2, y_tolerance=3) or ""
        out.extend(ln.strip() for ln in text.splitlines() if ln.strip())
    return out


def _pdf(name: str, data: bytes) -> Extracted:
    import pdfplumber
    lines: list[str] = []
    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            if len(pdf.pages) > MAX_PDF_PAGES:
                raise ImportProblem("too_big", f"That PDF has {len(pdf.pages)} pages; the limit is {MAX_PDF_PAGES}.")
            for page in pdf.pages:
                lines.extend(_page_lines(page))
    except ImportProblem:
        raise
    except Exception as e:
        raise ImportProblem("unreadable", "That PDF could not be read. It may be encrypted or damaged.") from e
    if sum(len(ln) for ln in lines) < 40:
        raise ImportProblem("scanned", "This PDF has no selectable text (it looks like a scan or photo). Download the text version from your school's portal, or paste the course codes instead.")
    return Extracted(name, "pdf", lines=lines)


def extract(name: str, data: bytes) -> Extracted:
    if not data:
        raise ImportProblem("empty", "That file is empty.")
    if len(data) > MAX_BYTES:
        raise ImportProblem("too_big", "That file is larger than 10 MB.")
    lower = name.lower()
    if data[:4] == b"%PDF":
        return _pdf(name, data)
    if data[:2] == b"PK":
        try:
            names = set(zipfile.ZipFile(io.BytesIO(data)).namelist())
        except zipfile.BadZipFile as e:
            raise ImportProblem("unreadable", "That file looks damaged.") from e
        if "xl/workbook.xml" in names:
            return _xlsx(name, data)
        if "word/document.xml" in names:
            return _docx(name, data)
        raise ImportProblem("unsupported", "That kind of file is not supported. Use a spreadsheet (.xlsx, .csv), a PDF, a Word document or a text file.")
    if data[:4] == b"\xd0\xcf\x11\xe0":
        raise ImportProblem("unsupported", "Older Excel and Word files (.xls, .doc) are not supported. Save as .xlsx or .docx, or export to PDF or CSV.")
    if data[:8].startswith((b"\x89PNG", b"\xff\xd8\xff", b"GIF8")):
        raise ImportProblem("scanned", "Images cannot be read. Use the PDF or spreadsheet version, or paste the course codes instead.")
    text = _decode(data)
    if "\x00" in text[:2000]:
        raise ImportProblem("unsupported", "That kind of file is not supported. Use a spreadsheet (.xlsx, .csv), a PDF, a Word document or a text file.")
    if lower.endswith((".csv", ".tsv")) or _looks_tabular(text):
        return _from_csv(name, text, "\t" if lower.endswith(".tsv") else None)
    return Extracted(name, "text", lines=[ln.strip() for ln in text.splitlines() if ln.strip()])
