"""A short first-come-first-served line for work that is heavy on the processor (Auto-plan, replacements).
Web requests wait without holding a thread or a database connection, so the rest of the site keeps answering."""
from __future__ import annotations
import asyncio
import threading
from collections import deque
from concurrent.futures import Future, wait
from contextlib import asynccontextmanager, contextmanager
from degreebuddy.core.env import env


class Busy(Exception):
    """The line is full, or the wait was too long. Nothing was started."""


class Slots:
    def __init__(self, running: int, waiting: int, wait_s: float):
        self.running, self.waiting, self.wait_s = running, waiting, wait_s
        self._free, self._line, self._lock = running, deque(), threading.Lock()

    def _ask(self) -> Future | None:
        """None when a place is free now, else our place in the line."""
        with self._lock:
            if self._free:
                self._free -= 1
                return None
            if len(self._line) >= self.waiting:
                raise Busy
            turn = Future()
            self._line.append(turn)
            return turn

    def _leave(self, turn: Future) -> bool:
        """Leave the line. False when our turn came at the same moment: the place is ours and must be used or released."""
        with self._lock:
            if turn in self._line:
                self._line.remove(turn)
                return True
            return False

    def release(self):
        with self._lock:
            if self._line:
                self._line.popleft().set_result(None)        # handed straight to the next in line, so nobody can jump in
            else:
                self._free += 1

    @asynccontextmanager
    async def queued(self):
        """For web requests."""
        turn = self._ask()
        if turn is not None:
            try:
                await asyncio.wait({asyncio.wrap_future(turn)}, timeout=self.wait_s)
            except BaseException:                            # the request was cancelled while waiting
                if not self._leave(turn):
                    self.release()
                raise
            if self._leave(turn):
                raise Busy
        try:
            yield
        finally:
            self.release()

    @contextmanager
    def held(self, wait_s: float | None = None):
        """The same line, for code that already runs in its own thread (Buddy)."""
        turn = self._ask()
        if turn is not None:
            wait([turn], timeout=self.wait_s if wait_s is None else wait_s)
            if self._leave(turn):
                raise Busy
        try:
            yield
        finally:
            self.release()


def _n(name: str, default: int) -> int:
    return int(env(name, str(default)) or default)


PLANNERS = Slots(_n("DEGREEBUDDY_MAX_PLANNERS", 2), _n("DEGREEBUDDY_PLANNER_QUEUE", 20), _n("DEGREEBUDDY_QUEUE_WAIT", 60))
SWAPS = Slots(_n("DEGREEBUDDY_MAX_SWAPS", 4), _n("DEGREEBUDDY_SWAP_QUEUE", 60), _n("DEGREEBUDDY_QUEUE_WAIT", 60))
