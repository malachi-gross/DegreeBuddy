"""Buddy's agent loop, tools and streaming route, driven by a scripted fake model (no network, no API key)."""
import json
from types import SimpleNamespace
import pytest
from degreebuddy.advisor.context import Op, PlanState
from degreebuddy.advisor.tools import ToolBox
from degreebuddy.api import advisor_routes
from degreebuddy.api.app import create_app
from degreebuddy.auth.mailer import MemoryMailer
from degreebuddy.db.models import School
from degreebuddy.db.session import make_session_factory
from degreebuddy.ingest import publish, review, rules_stage
from degreebuddy.tests.dbutil import test_engine
from degreebuddy.tests.test_accounts import H, client, sign_in
from degreebuddy.tests.test_api import static
from degreebuddy.tests.test_pipeline import ingest


class Stream:
    def __init__(self, resp): self.resp = resp
    def __enter__(self): return self
    def __exit__(self, *a): return False
    @property
    def text_stream(self):
        t = self.resp["text"]
        for i in range(0, len(t), 7):
            yield t[i:i + 7]
    def get_final_message(self):
        blocks = []
        if self.resp["text"]:
            blocks.append(SimpleNamespace(type="text", text=self.resp["text"]))
        for n, (name, inp) in enumerate(self.resp.get("tools", [])):
            blocks.append(SimpleNamespace(type="tool_use", id=f"tu{n}", name=name, input=inp))
        return SimpleNamespace(content=blocks, stop_reason="tool_use" if self.resp.get("tools") else "end_turn",
                               usage=SimpleNamespace(input_tokens=10, output_tokens=5, cache_read_input_tokens=0))


class FakeModel:
    """Plays a fixed list of model responses and records every call it receives."""
    def __init__(self, *script): self.script, self.calls = list(script), []
    @property
    def messages(self): return self
    def stream(self, **kw):
        self.calls.append(json.loads(json.dumps(kw, default=str)))
        return Stream(self.script.pop(0))


def E(code, term, status="planned"): return {"code": code, "term": term, "status": status, **({"grade": "A"} if status == "completed" else {})}


@pytest.fixture()
def rig(tmp_path, monkeypatch):
    monkeypatch.setenv("DEGREEBUDDY_COOKIE_SECURE", "0")
    monkeypatch.delenv("DEGREEBUDDY_DEV_ALLOW_ANY_EMAIL", raising=False)
    factory = make_session_factory(test_engine(f"{tmp_path}/adv.db"))
    with factory() as s:
        _, ed, _ = ingest(s)
        rules_stage.parse_rules(s, ed, static())
        review.evaluate_review(s, ed)
        publish.publish_edition(s, ed.id)
        eid = ed.id
        sc = s.query(School).first()
        sc.config = {**sc.config, "email_domains": ["demo.edu"]}
        s.commit()
    mail = MemoryMailer()

    def start(*script):
        model = FakeModel(*script)
        app = create_app(factory, mailer=mail, advisor_client=model)
        c, _ = sign_in(app, mail, "ann@demo.edu")
        return c, model

    return start, eid


def body(eid, enrollments, text="What should I take next?", programs=("cs-major",), turn="turn-aaaa1111", **extra):
    return {"messages": [{"role": "user", "content": text}], "turn_id": turn,
            "state": {"edition_id": eid, "student": {"enrollments": enrollments, "profile": {"cohort": "2026-fall", "programs": list(programs)}}}, **extra}


def events(r):
    assert r.status_code == 200, r.text
    return [json.loads(p[6:]) for p in r.text.split("\n\n") if p.startswith("data: ")]


def results(model, call=1):
    """tool_result payloads sent back to the model on the given call."""
    msg = model.calls[call]["messages"][-1]
    return [json.loads(b["content"]) for b in msg["content"] if b["type"] == "tool_result"]


def test_turn_streams_status_text_and_reads_the_plan(rig):
    start, eid = rig
    c, model = start({"text": "", "tools": [("get_plan", {})]}, {"text": "You are on track. Take COMP 210 next."})
    ev = events(c.post("/advisor/stream", json=body(eid, [E("COMP 110", 0, "completed")]), headers=H))
    kinds = [e["type"] for e in ev]
    assert kinds[0] == "status" and kinds[-1] == "done"
    assert "".join(e["text"] for e in ev if e["type"] == "text") == "You are on track. Take COMP 210 next."
    assert any(e["type"] == "status" and e.get("tool") == "get_plan" for e in ev)
    plan = results(model)[0]
    assert plan["entry"] == "2026-fall" and plan["tracked_programs"][0]["slug"] == "cs-major"
    assert plan["terms"][0]["courses"][0]["code"] == "COMP 110"
    first = model.calls[0]
    assert first["tools"][-1]["cache_control"] == {"type": "ephemeral"} and first["system"][0]["cache_control"] == {"type": "ephemeral"}


def test_proposal_is_checked_then_shown_and_nothing_is_applied(rig):
    start, eid = rig
    ops = [{"op": "add", "code": "COMP 210", "term": 1}]
    c, model = start({"text": "", "tools": [("propose_changes", {"title": "Add COMP 210", "reason": "Next core course", "ops": ops})]}, {"text": "Done."})
    ev = events(c.post("/advisor/stream", json=body(eid, [E("COMP 110", 0, "completed")]), headers=H))
    card = next(e["card"] for e in ev if e["type"] == "card")
    assert card["type"] == "plan_change" and card["ops"][0]["op"] == "add" and card["ops"][0]["code"] == "COMP 210" and card["ops"][0]["title"] == "Data Structures"
    assert card["terms"]["1"].startswith("Spring")
    assert card["progress"][0]["after"] > card["progress"][0]["before"]
    r = results(model)[0]
    assert r["ok"] and r["applies_only_when_student_presses_apply"]


def test_proposal_that_breaks_prerequisites_is_not_shown(rig):
    start, eid = rig
    ops = [{"op": "add", "code": "COMP 210", "term": 0}]            # no COMP 110 before it
    c, model = start({"text": "", "tools": [("propose_changes", {"title": "Add COMP 210", "ops": ops})]}, {"text": "I could not do that."})
    ev = events(c.post("/advisor/stream", json=body(eid, []), headers=H))
    assert not [e for e in ev if e["type"] == "card"]
    r = results(model)[0]
    assert r["ok"] is False and r["no_card_shown"] and "COMP 210" in json.dumps(r["new_errors"])


def test_made_up_course_cannot_reach_a_card(rig):
    start, eid = rig
    c, model = start({"text": "", "tools": [("propose_changes", {"title": "x", "ops": [{"op": "add", "code": "COMP 999", "term": 1}]}),
                                            ("show_courses", {"courses": [{"code": "FAKE 100"}]})]}, {"text": "ok"})
    ev = events(c.post("/advisor/stream", json=body(eid, []), headers=H))
    assert not [e for e in ev if e["type"] == "card"]
    out = results(model)
    assert "not a course in this catalog" in out[0]["error"] and "not in this catalog" in out[1]["error"]


def test_move_remove_status_and_track(rig):
    start, eid = rig
    ops = [{"op": "move", "code": "COMP 110", "term": 1}, {"op": "set_status", "code": "COMP 110", "status": "in_progress"}, {"op": "remove", "code": "COMP 210"},
           {"op": "untrack", "program": "cs-major"}, {"op": "track", "program": "cs-major"}]
    c, model = start({"text": "", "tools": [("propose_changes", {"title": "Shuffle", "ops": ops})]}, {"text": "ok"})
    ev = events(c.post("/advisor/stream", json=body(eid, [E("COMP 110", 0), E("COMP 210", 2)]), headers=H))
    card = next(e["card"] for e in ev if e["type"] == "card")
    assert [o["op"] for o in card["ops"]] == ["move", "set_status", "remove", "untrack", "track"]
    assert card["ops"][0]["from_term"] == 0 and card["ops"][0]["term"] == 1


def test_read_tools_search_audit_requisites_options(rig):
    start, eid = rig
    calls = [("search_courses", {"q": "structures"}), ("get_audit", {"program": "cs-major"}), ("check_requisites", {"code": "COMP 210", "term": 1}),
             ("get_course", {"code": "comp 210"}), ("validate_plan", {}), ("list_programs", {}), ("requirement_options", {"program": "cs-major", "step": 1}),
             ("show_progress", {}), ("show_term", {"term": 0}), ("suggest_replies", {"replies": ["Yes", "No"]}),
             ("show_courses", {"courses": [{"code": "COMP 210", "why": "Next in the core"}]})]
    c, model = start({"text": "", "tools": calls}, {"text": "ok"})
    ev = events(c.post("/advisor/stream", json=body(eid, [E("COMP 110", 0, "completed")]), headers=H))
    out = results(model)
    assert out[0]["courses"][0]["code"] == "COMP 210"
    assert out[1]["program"] == "cs-major" and out[1]["next_steps"] and "percent_planned_or_done" in out[1]
    assert out[2]["prerequisites_met"] is True and out[3]["title"] == "Data Structures" and out[3]["requisites"]
    assert out[4]["errors"] == 0 and out[5]["programs"][0]["slug"] == "cs-major"
    assert out[6]["courses"][0]["code"] == "COMP 210"
    types = [e["card"]["type"] for e in ev if e["type"] == "card"]
    assert types == ["progress", "term", "replies", "courses"]
    courses = next(e["card"] for e in ev if e["type"] == "card" and e["card"]["type"] == "courses")
    assert courses["items"][0]["ready"] is True and courses["items"][0]["term"] == 1 and courses["items"][0]["counts_for"] == ["Computer Science, B.S."]


def test_plan_changes_note_and_privacy(rig):
    start, eid = rig
    c, model = start({"text": "ok"})
    events(c.post("/advisor/stream", json=body(eid, [], changes="added COMP 110 to Fall 2026"), headers=H))
    sent = model.calls[0]
    assert sent["messages"][-1]["content"].startswith("<plan_changes>added COMP 110 to Fall 2026</plan_changes>")
    assert "ann@demo.edu" not in json.dumps(sent)


def test_state_updates_are_seen_by_tools_mid_turn(rig, monkeypatch):
    start, eid = rig
    c, model = start({"text": "", "tools": [("get_plan", {})]}, {"text": "", "tools": [("get_plan", {})]}, {"text": "ok"})
    newer = PlanState.model_validate(body(eid, [E("COMP 110", 0), E("COMP 210", 1)])["state"])
    orig = advisor_routes.TurnStates.get

    def get(self, turn_id):
        if len(model.calls) >= 2:                      # the second tool call: the student has added a course since the first
            with self._lock:
                uid = self._d[turn_id][0]
            self.set(uid, turn_id, newer)
        return orig(self, turn_id)
    monkeypatch.setattr(advisor_routes.TurnStates, "get", get)
    events(c.post("/advisor/stream", json=body(eid, [E("COMP 110", 0)]), headers=H))
    first, second = results(model, 1)[0], results(model, 2)[0]
    assert sum(len(t["courses"]) for t in first["terms"]) == 1
    assert sum(len(t["courses"]) for t in second["terms"]) == 2 and "edited their plan" in second["note"]


def test_turn_state_endpoint_is_owner_only(rig):
    start, eid = rig
    c, _ = start({"text": "ok"})
    st = body(eid, [])["state"]
    assert c.post("/advisor/turn/turn-bbbb2222/state", json=st, headers=H).status_code == 200
    assert c.post("/advisor/turn/turn-bbbb2222/state", json=st).status_code == 403            # CSRF header
    assert c.post("/advisor/turn/turn-bbbb2222/state", json={**st, "edition_id": "x"}, headers=H).status_code == 422


def test_auth_csrf_validation_and_rate_limit(rig, monkeypatch):
    start, eid = rig
    c, model = start(*[{"text": "ok"}] * 5)
    anon = client(create_app(make_session_factory(test_engine()), advisor_client=FakeModel()))
    assert anon.post("/advisor/stream", json=body(eid, []), headers=H).status_code == 401
    assert c.post("/advisor/stream", json=body(eid, [])).status_code == 403
    bad = body(eid, [])
    bad["messages"] = [{"role": "assistant", "content": "hi"}]
    assert c.post("/advisor/stream", json=bad, headers=H).status_code == 422
    assert c.post("/advisor/stream", json=body(eid + 99, []), headers=H).status_code == 404
    monkeypatch.setattr(advisor_routes, "PER_HOUR", 2)
    assert [c.post("/advisor/stream", json=body(eid, [], turn=f"turn-cccc000{i}"), headers=H).status_code for i in range(3)] == [200, 200, 429]


def test_model_failure_becomes_an_error_event(rig):
    start, eid = rig

    class Boom(FakeModel):
        def stream(self, **kw): raise RuntimeError("network down")
    _, factory = None, None
    c, model = start({"text": "x"})
    model.stream = Boom().stream
    ev = events(c.post("/advisor/stream", json=body(eid, []), headers=H))
    assert ev[-1]["type"] == "error" and "try again" in ev[-1]["message"].lower()


def test_tool_loop_is_bounded(rig):
    start, eid = rig
    c, model = start(*[{"text": "", "tools": [("get_plan", {})]}] * 12)
    ev = events(c.post("/advisor/stream", json=body(eid, []), headers=H))
    assert len(model.calls) == 8 and ev[-1]["type"] == "done"
    assert "ran out of steps" in "".join(e.get("text", "") for e in ev)


def test_disabled_without_key_and_status(tmp_path, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("DEGREEBUDDY_COOKIE_SECURE", "0")
    factory = make_session_factory(test_engine(f"{tmp_path}/off.db"))
    with factory() as s:
        ingest(s)
        sc = s.query(School).first()
        sc.config = {**sc.config, "email_domains": ["demo.edu"]}
        s.commit()
    mail = MemoryMailer()
    app = create_app(factory, mailer=mail)
    assert client(app).get("/advisor/status").json() == {"enabled": False}
    c, _ = sign_in(app, mail)
    assert c.post("/advisor/stream", json=body(1, []), headers=H).status_code == 503


def test_eval_checks_catch_invented_courses_and_bad_proposals():
    from degreebuddy.advisor.evals.checks import check_turn, codes_in
    known = lambda c: c in {"COMP 110", "COMP 210"}              # noqa: E731
    assert codes_in("Take COMP 210 then MATH 231.") == {"COMP 210", "MATH 231"}
    done = {"type": "done"}
    clean = [{"type": "text", "text": "Take COMP 210."}, {"type": "card", "card": {"type": "plan_change", "ops": [{"op": "add", "code": "COMP 210", "term": 1}]}}, done]
    assert check_turn(clean, known_code=known, plan_codes={"COMP 110"}) == []
    bad = [{"type": "text", "text": "Take COMP 999."}, {"type": "card", "card": {"type": "plan_change", "ops": [{"op": "add", "code": "COMP 110", "term": 1}]}}]
    out = check_turn(bad, known_code=known, plan_codes={"COMP 110"})
    assert any("COMP 999" in p for p in out) and any("already in the plan" in p for p in out) and any("did not finish" in p for p in out)
