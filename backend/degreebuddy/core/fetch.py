"""Polite, cached fetcher shared by every school adapter.

Rules enforced here (not per-school): identify ourselves, obey robots.txt,
rate-limit per host, cache every response on disk so re-runs cost nothing.
"""
from __future__ import annotations
import hashlib, json, time, urllib.robotparser
from pathlib import Path
from urllib.parse import urlparse
import requests

USER_AGENT = "DegreeBuddyResearchBot/0.1 (degree-planning research; polite crawler)"


class PoliteFetcher:
    def __init__(self, cache_dir: Path, min_interval: float = 1.2, offline: bool = False, robots_exempt_prefixes: tuple[str, ...] = ()):
        self.offline = offline
        self.exempt = robots_exempt_prefixes      # path prefixes the site owner has said we may fetch although robots.txt disallows them (set per school, with the reason)
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.min_interval = min_interval
        self._last: dict[str, float] = {}
        self._robots: dict[str, urllib.robotparser.RobotFileParser] = {}
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT

    def _path(self, url: str) -> Path:
        h = hashlib.sha1(url.encode()).hexdigest()[:16]
        return self.cache_dir / f"{h}.json"

    def allowed(self, url: str) -> bool:
        host = urlparse(url)
        if any(host.path.startswith(p) for p in self.exempt):
            return True
        base = f"{host.scheme}://{host.netloc}"
        if base not in self._robots:
            rp = urllib.robotparser.RobotFileParser()
            r = self._request(base + "/robots.txt")
            rp.parse(r.text.splitlines() if r is not None and r.status_code == 200 else [])
            self._robots[base] = rp
        return self._robots[base].can_fetch(USER_AGENT, url)

    def _request(self, url: str, tries: int = 4):
        for i in range(tries):
            try:
                return self.session.get(url, timeout=60)
            except requests.exceptions.RequestException:
                time.sleep(5 * (i + 1))
        return None

    def get(self, url: str, retries: int = 3) -> dict:
        """Return {url,status,fetched_at,text}. Cached; never refetches a 200."""
        p = self._path(url)
        if p.exists():
            return json.loads(p.read_text())
        if self.offline:
            return {"url": url, "status": 0, "fetched_at": None, "text": ""}  # cache miss, no network
        if not self.allowed(url):
            raise PermissionError(f"robots.txt disallows {url}")
        host = urlparse(url).netloc
        for attempt in range(retries):
            wait = self.min_interval - (time.time() - self._last.get(host, 0))
            if wait > 0:
                time.sleep(wait)
            self._last[host] = time.time()
            r = self._request(url)
            if r is None or r.status_code in (429, 503):
                time.sleep(10 * (attempt + 1))  # back off, never hammer
                continue
            rec = {"url": url, "status": r.status_code, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "text": r.text}
            if r.status_code == 200:
                p.write_text(json.dumps(rec))
            return rec
        return {"url": url, "status": 503, "fetched_at": None, "text": ""}
