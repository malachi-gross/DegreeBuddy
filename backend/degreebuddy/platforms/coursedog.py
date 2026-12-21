"""Coursedog catalogs (used by Duke). The public bulletin page is a JavaScript app that loads its data from
Coursedog's JSON API; this client reads the same data the same way (same headers the page sends), at a polite
pace, and caches every response on disk so re-runs cost nothing."""
from __future__ import annotations
import json, time
from pathlib import Path
from urllib.parse import urlencode
import requests

API = "https://app.coursedog.com/api/v1"
USER_AGENT = "DegreeBuddyResearchBot/0.1 (degree-planning research; polite crawler)"


class Coursedog:
    def __init__(self, host: str, cache_dir: Path, min_interval: float = 1.2):
        """host: the bulletin's own address, e.g. 'undergraduate.bulletins.duke.edu'."""
        self.host, self.min_interval, self._last = host, min_interval, 0.0
        self.cache = Path(cache_dir); self.cache.mkdir(parents=True, exist_ok=True)
        self.s = requests.Session()
        self.s.headers.update({"User-Agent": USER_AGENT, "X-Requested-With": "coursedog-core",
                               "Origin": f"https://{host}", "Referer": f"https://{host}/", "Content-Type": "application/json"})
        info = self._get("/catalogs/urls", {"url": host})
        self.school, self.catalog = info["school"], info["catalog"]

    def _wait(self):
        d = self._last + self.min_interval - time.time()
        if d > 0: time.sleep(d)
        self._last = time.time()

    def _call(self, method: str, path: str, params: dict, body=None, tries: int = 4):
        url = f"{API}{path}?{urlencode(params)}"
        for i in range(tries):
            self._wait()
            try:
                r = self.s.request(method, url, data=json.dumps(body) if body is not None else None, timeout=90)
            except requests.ConnectionError:
                if i == tries - 1: raise
                time.sleep(5 * (i + 1)); continue
            if r.status_code == 200: return r.json()
            if r.status_code in (429, 500, 502, 503, 504): time.sleep(5 * (i + 1)); continue
            r.raise_for_status()
        r.raise_for_status()

    def _get(self, path, params): return self._call("GET", path, params)

    def _cached(self, key: str, fn):
        p = self.cache / f"{key}.json"
        if p.exists(): return json.loads(p.read_text())
        v = fn(); p.write_text(json.dumps(v)); return v

    def courses_page(self, skip: int, limit: int = 500) -> dict:
        c = self.catalog
        return self._cached(f"courses_{skip}_{limit}", lambda: self._call(
            "POST", f"/cm/{self.school}/courses/search/$filters",
            {"catalogId": c["id"], "skip": skip, "limit": limit, "orderBy": "code", "formatDependents": "false", "ignoreEffectiveDating": "false"},
            c["coursesFilters"]))

    def programs_page(self, skip: int, limit: int = 500) -> dict:
        c = self.catalog
        return self._cached(f"programs_{skip}_{limit}", lambda: self._call(
            "POST", f"/cm/{self.school}/programs/search/$filters",
            {"catalogId": c["id"], "skip": skip, "limit": limit, "orderBy": "code", "formatDependents": "false", "ignoreEffectiveDating": "false"},
            {}))   # the catalog's own programsFilters match nothing here; callers filter by career instead

    def _all(self, page) -> list[dict]:
        out, skip = [], 0
        while True:
            r = page(skip)
            out += r["data"]
            skip += len(r["data"])
            if not r["data"] or skip >= r.get("listLength", skip): return out

    def all_courses(self) -> list[dict]: return self._all(self.courses_page)
    def all_programs(self) -> list[dict]: return self._all(self.programs_page)
