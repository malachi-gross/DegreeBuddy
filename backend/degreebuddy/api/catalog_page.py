"""The school's own catalog page, cleaned up so the review dashboard can show it beside the rules read from it.

UNC and NC State refuse to be embedded by other sites, so the page is fetched here and returned as HTML for a sandboxed frame
(no scripts, no forms). Only addresses already stored with the catalog are fetched; callers never pass a URL.
"""
from __future__ import annotations
import html
import re
import threading
import time
from collections import OrderedDict
from urllib.parse import urljoin, urlparse
import requests
from bs4 import BeautifulSoup
from degreebuddy.core.fetch import USER_AGENT

TTL_S, KEEP, TIMEOUT_S = 3600.0, 24, 15
EMBEDDABLE = {"undergraduate.bulletins.duke.edu"}      # allows framing, and draws its pages with scripts, so a cleaned copy would be blank
DROP = "script, noscript, iframe, object, embed, form, base, meta, link, #tabs, #breadcrumb, .onscreen, .print-links"
STYLE = """body{background:#fff!important;padding:16px!important;margin:0!important;min-width:0!important}
.tab_content{display:block!important;visibility:visible!important;height:auto!important}
#content{width:auto!important;float:none!important;margin:0!important;padding:0!important}
.db-tab{font:700 13px system-ui;text-transform:uppercase;letter-spacing:.05em;border-top:2px solid #16181d;margin:28px 0 12px;padding-top:8px;color:#4a505c}
table{max-width:100%}"""

_cache: OrderedDict[str, tuple[float, str]] = OrderedDict()
_guard = threading.Lock()
_one_at_a_time = threading.Lock()


class PageError(Exception):
    pass


def _cached(url: str) -> str | None:
    with _guard:
        hit = _cache.get(url)
        return hit[1] if hit and time.monotonic() - hit[0] < TTL_S else None


def download(url: str) -> str:
    """The page's HTML, kept in memory for an hour so stepping back and forth does not ask the school again."""
    if urlparse(url).scheme != "https":
        raise PageError("no catalog page is recorded for this")
    text = _cached(url)
    if text is not None:
        return text
    with _one_at_a_time:                  # polite, and two requests for one page share a single download
        text = _cached(url)
        if text is not None:
            return text
        for last in (False, True):        # the schools' sites now and then drop a connection; asking again works
            try:
                r = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_S)
                break
            except requests.RequestException:
                if last:
                    raise PageError("the school's catalog did not answer")
                time.sleep(1)
        if r.status_code != 200 or urlparse(r.url).hostname != urlparse(url).hostname:
            raise PageError(f"the school's catalog answered with an error ({r.status_code})")
        with _guard:
            _cache[url] = (time.monotonic(), r.text)
            while len(_cache) > KEEP:
                _cache.popitem(last=False)
        return r.text


def clean(page: str, url: str, course: str | None = None) -> tuple[str, bool]:
    """(HTML for a sandboxed frame, whether `course` was found). With `course`, only that course's entry is kept."""
    doc = BeautifulSoup(page, "lxml")
    sheets = [urljoin(url, l["href"]) for l in doc.select("link[rel=stylesheet][href]") if "print" not in l["href"]]
    tabs = {a["href"][1:]: a.get_text(" ", strip=True) for a in doc.select("#tabs a[href^='#']")}
    body = doc.select_one("#content") or doc.body or doc
    for el in body.select(DROP):
        el.decompose()
    for el in body.find_all(True):
        for k in [k for k, v in el.attrs.items() if k.startswith("on") or (k in ("href", "src") and str(v).strip().lower().startswith("javascript:"))]:
            del el[k]
    found = True
    if course:
        want = re.compile(rf"^\W*{re.escape(course)}(?![A-Za-z0-9])")
        block = next((b for b in body.select(".courseblock") if want.match(re.sub(r"\s+", " ", b.get_text(" ", strip=True)))), None)
        found = block is not None
        inner = str(block if found else body)
    else:
        panes = body.select(".tab_content")
        if panes:      # the site shows one tab at a time with a script; here they follow each other, requirements first
            panes.sort(key=lambda p: "requirements" not in p.get("id", ""))
            title = body.select_one("h1")
            inner = (str(title) if title else "") + "".join(
                f'<div class="db-tab">{html.escape(tabs.get(re.sub("container$", "", p.get("id", "")), tabs.get(p.get("id", ""), "")) or "Overview")}</div>{p}' for p in panes)
        else:
            inner = str(body)
    links = "".join(f'<link rel="stylesheet" href="{html.escape(s)}">' for s in sheets)
    out = (f'<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src \'none\'; form-action \'none\'">'
           f'<base href="{html.escape(url)}" target="_blank">{links}<style>{STYLE}</style></head><body><div id="content">{inner}</div></body></html>')
    return out, found


def source_for(url: str, course: str | None = None) -> dict:
    if urlparse(url).hostname in EMBEDDABLE:
        # Duke's bulletin has no page per course, only a search page: the saved catalog text is the better comparison
        return {"url": url, "embed": None if course else url, "html": None, "found": course is None}
    out, found = clean(download(url), url, course)
    return {"url": url, "embed": None, "html": out, "found": found}
