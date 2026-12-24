"""Busy moments put students in a line instead of refusing them, and students on one network do not use up each other's limits."""
import threading
import time
import pytest
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from degreebuddy.api.limits import Limit, client_ip, in_line
from degreebuddy.core.slots import Busy, Slots

A, B = "a" * 32, "b" * 32


def at_once(n, fn):
    out = [None] * n
    def run(i): out[i] = fn(i)
    ts = [threading.Thread(target=run, args=(i,)) for i in range(n)]
    [t.start() for t in ts]; [t.join(20) for t in ts]
    return out


def app_with(slots, work_s=0.1, limit=None):
    app, seen = FastAPI(), {"now": 0, "most": 0}
    lock = threading.Lock()

    @app.post("/work", dependencies=[Depends(in_line(slots, limit))])
    def work(fail: bool = False):
        with lock:
            seen["now"] += 1; seen["most"] = max(seen["most"], seen["now"])
        time.sleep(work_s)
        with lock:
            seen["now"] -= 1
        if fail:
            raise HTTPException(422, "no")
        return {}

    @app.get("/light")
    def light(): return {}
    return app, seen


def test_waiting_students_are_served_and_only_so_many_run_at_once():
    app, seen = app_with(Slots(2, 20, 10))
    with TestClient(app) as c:
        assert at_once(12, lambda i: c.post("/work").status_code) == [200] * 12
    assert seen["most"] == 2


def test_a_long_line_does_not_block_the_rest_of_the_site():
    app, _ = app_with(Slots(1, 80, 20), work_s=0.03)
    with TestClient(app) as c:                                           # 60 waiting is more than the server has threads
        codes = []
        t = threading.Thread(target=lambda: codes.extend(at_once(60, lambda i: c.post("/work").status_code)))
        t.start(); time.sleep(0.3)
        t0 = time.monotonic()
        assert c.get("/light").status_code == 200 and time.monotonic() - t0 < 0.5
        t.join(20)
    assert codes == [200] * 60


def test_full_line_and_long_wait_say_try_again_and_do_not_count():
    limit = Limit("limit", browser=2, network=2, unnamed=2)
    slots = Slots(1, 0, 5)
    app, _ = app_with(slots, 0, limit)
    with TestClient(app) as c:
        with slots.held():
            r = c.post("/work")
            assert r.status_code == 503 and int(r.headers["Retry-After"]) > 0 and "try again" in r.json()["detail"]
            assert [c.post("/work").status_code for _ in range(3)] == [503] * 3
        assert [c.post("/work").status_code for _ in range(3)] == [200, 200, 429]
    slow = Slots(1, 5, 0.05)
    app, _ = app_with(slow, 0)
    with TestClient(app) as c:
        with slow.held():
            assert c.post("/work").status_code == 503
        assert c.post("/work").status_code == 200                          # the one who gave up left no hole in the line


def test_a_failed_request_gives_its_place_back():
    app, _ = app_with(Slots(1, 0, 1), 0)
    with TestClient(app) as c:
        assert [c.post("/work", params={"fail": True}).status_code for _ in range(3)] == [422] * 3
        assert c.post("/work").status_code == 200


def test_the_line_is_first_come_first_served_for_threads_too():
    slots, order = Slots(1, 5, 5), []
    def go(i):
        with slots.held():
            order.append(i)
    with slots.held():
        ts = [threading.Thread(target=go, args=(i,)) for i in range(4)]
        for t in ts:
            t.start(); time.sleep(0.03)
    [t.join(5) for t in ts]
    assert order == [0, 1, 2, 3]
    with slots.held(), pytest.raises(Busy):
        with slots.held(wait_s=0.01):
            pass
    with slots.held():
        pass


def limited(limit):
    app = FastAPI()
    @app.post("/x", dependencies=[Depends(limit)])
    def x(): return {}
    @app.get("/ip")
    def ip(request: Request): return client_ip(request)
    return TestClient(app)


def test_two_browsers_on_one_network_have_their_own_limit():
    c = limited(Limit("slow down", browser=3, network=8, unnamed=1))
    hit = lambda **h: c.post("/x", headers=h).status_code
    a, b = {"X-DegreeBuddy-Browser": A}, {"X-DegreeBuddy-Browser": B}
    assert [hit(**a) for _ in range(4)] == [200, 200, 200, 429]
    assert [hit(**b) for _ in range(4)] == [200, 200, 200, 429]
    assert [hit(), hit()] == [200, 429]                                    # no number: the stricter count
    assert hit(**{"X-DegreeBuddy-Browser": "x"}) == 429                    # not a real number
    assert hit(**{"X-DegreeBuddy-Browser": "c" * 32}) == 200               # the 8th from this network
    r = c.post("/x", headers={"X-DegreeBuddy-Browser": "d" * 32})          # changing the number does not get past the network limit
    assert r.status_code == 429 and 0 < int(r.headers["Retry-After"]) <= 3600


def test_old_counts_expire():
    c = limited(Limit("slow down", browser=1, network=5, unnamed=1, seconds=0.2))
    assert [c.post("/x").status_code, c.post("/x").status_code] == [200, 429]
    time.sleep(0.25)
    assert c.post("/x").status_code == 200


def test_address_comes_only_from_the_header_our_host_sets(monkeypatch):
    c = limited(Limit("x", browser=1, network=1, unnamed=1))
    ip = lambda **h: c.get("/ip", headers=h).json()
    assert ip(**{"X-Real-IP": "9.9.9.9", "X-Forwarded-For": "8.8.8.8"}) == "testclient"
    monkeypatch.setenv("DEGREEBUDDY_CLIENT_IP_HEADER", "x-real-ip")
    assert ip(**{"X-Real-IP": "9.9.9.9", "X-Forwarded-For": "8.8.8.8"}) == "9.9.9.9"
    assert ip(**{"X-Real-IP": "2001:db8:1:2:aaaa::1"}) == ip(**{"X-Real-IP": "2001:db8:1:2:bbbb::9"}) == "2001:db8:1:2::"
    assert ip(**{"X-Real-IP": "::ffff:9.9.9.9"}) == "9.9.9.9"
