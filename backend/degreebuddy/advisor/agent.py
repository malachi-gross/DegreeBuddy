"""The agent loop: call the model, run the tools it asks for, feed the results back, stream everything the student should see.

Yields plain dict events: {"type": "status"|"text"|"card"|"error"|"done", ...}. The route turns them into server-sent events."""
from __future__ import annotations
import json
from typing import Iterator
from degreebuddy.advisor.prompt import SYSTEM
from degreebuddy.advisor.tools import STATUS_TEXT, TOOLS, ToolBox

MAX_ITERATIONS = 8
MAX_TOOL_CALLS = 16
RESULT_LIMIT = 14000


def _block(b) -> dict:
    t = getattr(b, "type", None)
    if t == "tool_use":
        return {"type": "tool_use", "id": b.id, "name": b.name, "input": b.input}
    return {"type": "text", "text": getattr(b, "text", "")}


def _result_text(result) -> str:
    s = json.dumps(result, ensure_ascii=False, default=str)
    return s if len(s) <= RESULT_LIMIT else s[:RESULT_LIMIT] + '..."(truncated)'


def run_turn(client, toolbox: ToolBox, messages: list[dict], *, model: str, school: str, max_tokens: int = 1800) -> Iterator[dict]:
    system = [{"type": "text", "text": SYSTEM.format(school=school), "cache_control": {"type": "ephemeral"}}]
    convo = [dict(m) for m in messages]
    usage = {"input": 0, "output": 0, "cache_read": 0, "tool_calls": 0}
    yield {"type": "status", "text": "Reading your plan"}
    spoke = False                                   # text already streamed this turn: separate the next burst from it
    try:
        for _ in range(MAX_ITERATIONS):
            first = True
            with client.messages.stream(model=model, max_tokens=max_tokens, system=system, tools=TOOLS, messages=convo) as stream:
                for t in stream.text_stream:
                    if t:
                        if first and spoke:
                            yield {"type": "text", "text": "\n\n"}
                        first, spoke = False, True
                        yield {"type": "text", "text": t}
                final = stream.get_final_message()
            u = getattr(final, "usage", None)
            if u is not None:
                usage["input"] += getattr(u, "input_tokens", 0) or 0
                usage["output"] += getattr(u, "output_tokens", 0) or 0
                usage["cache_read"] += getattr(u, "cache_read_input_tokens", 0) or 0
            uses = [b for b in final.content if getattr(b, "type", None) == "tool_use"]
            if getattr(final, "stop_reason", None) != "tool_use" or not uses:
                break
            convo.append({"role": "assistant", "content": [_block(b) for b in final.content]})
            results = []
            for b in uses:
                usage["tool_calls"] += 1
                if usage["tool_calls"] > MAX_TOOL_CALLS:
                    results.append({"type": "tool_result", "tool_use_id": b.id, "content": '{"error": "too many tool calls this turn; answer with what you have"}', "is_error": True})
                    continue
                label = STATUS_TEXT.get(b.name)
                if label:
                    yield {"type": "status", "text": label, "tool": b.name}
                out = toolbox.run(b.name, b.input if isinstance(b.input, dict) else {})
                for c in out.cards:
                    yield {"type": "card", "card": c}
                results.append({"type": "tool_result", "tool_use_id": b.id, "content": _result_text(out.result), **({"is_error": True} if out.is_error else {})})
            convo.append({"role": "user", "content": results})
            yield {"type": "status", "text": "Thinking it through"}
        else:
            yield {"type": "text", "text": "\n\nI ran out of steps on that one. Ask me again more narrowly and I will pick it up."}
    except GeneratorExit:
        raise
    except Exception as e:                       # the model or network failed: tell the student, keep the panel usable
        yield {"type": "error", "message": "Buddy could not finish that. Please try again.", "detail": type(e).__name__}
        return
    yield {"type": "done", "usage": usage}
