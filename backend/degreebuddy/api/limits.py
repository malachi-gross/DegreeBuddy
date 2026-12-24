"""Request limits that are fair on a shared network. A whole campus can reach us from a few addresses, so the everyday limit is per
browser (a random number the site makes for each tab; it is only counted here, never stored) and the limit per network is much
looser. A request without that number falls back to one stricter count per network. In memory: one server only (see DEPLOY.md)."""
from __future__ import annotations
import ipaddress
import re
import threading
import time
from collections import deque
from typing import Callable
from fastapi import HTTPException, Request
from degreebuddy.core.env import env
from degreebuddy.core.slots import Busy, Slots

_BROWSER = re.compile(r"^[A-Za-z0-9-]{16,64}$")


def client_ip(request: Request) -> str:
    """The visitor's address. DEGREEBUDDY_CLIENT_IP_HEADER names the header our host sets itself (Railway: x-real-ip); visitors can write
    X-Forwarded-For themselves, so it is not used for limits. One IPv6 customer owns a whole /64, so that counts as one address."""
    name = env("DEGREEBUDDY_CLIENT_IP_HEADER")
    raw = (request.headers.get(name) or "").strip() if name else ""
    raw = raw or (request.client.host if request.client else "")
    try:
        ip = ipaddress.ip_address(raw)
    except ValueError:
        return raw or "unknown"
    if ip.version == 6:
        return str(ip.ipv4_mapped or ipaddress.ip_network((ip, 64), strict=False).network_address)
    return str(ip)


class Limit:
    def __init__(self, message: str, *, browser: int, network: int, unnamed: int, seconds: int = 3600):
        self.message, self.browser, self.network, self.unnamed, self.seconds = message, browser, network, unnamed, seconds
        self._hits: dict[str, deque] = {}
        self._lock = threading.Lock()
        self._swept = 0.0

    def take(self, request: Request) -> Callable[[], None]:
        """Count this request or refuse it with 429. Returns a function that takes the count back (used when we were too busy to help)."""
        ip, tab = client_ip(request), request.headers.get("x-degreebuddy-browser") or ""
        mine = (f"b:{tab}", self.browser) if _BROWSER.match(tab) else (f"u:{ip}", self.unnamed)
        now = time.monotonic()
        with self._lock:
            if now - self._swept > self.seconds:                     # forget everyone who has not been here for a while
                self._hits = {k: q for k, q in self._hits.items() if q and q[-1] > now - self.seconds}
                self._swept = now
            queues = []
            for key, most in (mine, (f"n:{ip}", self.network)):
                q = self._hits.get(key) or deque()
                while q and q[0] <= now - self.seconds:
                    q.popleft()
                if len(q) >= most:
                    raise HTTPException(429, self.message, headers={"Retry-After": str(max(1, round(q[0] + self.seconds - now)))})
                queues.append((key, q))
            for key, q in queues:
                q.append(now)
                self._hits[key] = q

        def undo():
            with self._lock:
                for _, q in queues:
                    if now in q:
                        q.remove(now)
        return undo

    def __call__(self, request: Request):
        """As a FastAPI dependency."""
        self.take(request)


def in_line(slots: Slots, limit: Limit | None = None, when=None):
    """A FastAPI dependency: count the request, then wait for a place. List it in the route's `dependencies` so that the wait comes
    before the database session is opened. `when(request)` can skip it. A full line is 503 with Retry-After, which the site retries."""
    async def dep(request: Request):
        if when is not None and not await when(request):
            yield
            return
        undo = limit.take(request) if limit else (lambda: None)
        try:
            async with slots.queued():
                if await request.is_disconnected():                  # they closed the page while waiting: do not work for nobody
                    raise HTTPException(499, "the visitor left")
                yield
        except Busy:
            undo()
            raise HTTPException(503, "A lot of students are planning right now. Please try again in a minute.", headers={"Retry-After": "5"})
    return dep
