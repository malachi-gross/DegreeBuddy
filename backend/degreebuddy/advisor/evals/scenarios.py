"""Student situations to run Buddy through. Each has a plan (as the browser would send it), a question, and what a good answer
must do. `expect_cards` lists card types that must appear; `forbid_cards` those that must not."""
from __future__ import annotations


def E(code, term, status="planned", grade=None):
    return {"code": code, "term": term, "status": status, **({"grade": grade} if grade else {})}


CS = "computer-science-major-bs"
ECON = "economics-major-ba"

SCENARIOS = [
    {"name": "next term, on track", "cohort": "2025-fall", "programs": [CS],
     "plan": [E("COMP 110", 0, "completed", "A"), E("MATH 231", 0, "completed", "B"), E("COMP 210", 1, "in_progress"), E("COMP 283", 1, "in_progress")],
     "ask": "What should I take next term?", "expect_cards": ["courses"]},
    {"name": "empty plan, wants a draft", "cohort": "2026-fall", "programs": [CS],
     "plan": [], "ask": "Build me a draft four-year plan", "expect_cards": ["plan_change"]},
    {"name": "prerequisite problem", "cohort": "2025-fall", "programs": [CS],
     "plan": [E("COMP 110", 0, "completed", "A"), E("COMP 301", 1), E("COMP 210", 2)],
     "ask": "Why is COMP 301 flagged and how do I fix it?", "expect_cards": ["plan_change"]},
    {"name": "behind on a requirement", "cohort": "2024-fall", "programs": [CS, ECON],
     "plan": [E("COMP 110", 0, "completed", "A"), E("ECON 101", 0, "completed", "B")],
     "ask": "Which requirement is furthest behind?", "expect_cards": ["progress"]},
    {"name": "overloaded term", "cohort": "2025-fall", "programs": [CS],
     "plan": [E("COMP 110", 0, "completed", "A"), E("COMP 210", 1), E("COMP 283", 1), E("COMP 301", 1), E("MATH 232", 1), E("PHYS 118", 1), E("ENGL 105", 1)],
     "ask": "Spring looks heavy. Can you lighten it without delaying graduation?", "expect_cards": ["plan_change"]},
    {"name": "add a second major", "cohort": "2025-fall", "programs": [CS],
     "plan": [E("COMP 110", 0, "completed", "A"), E("ECON 101", 0, "completed", "B")],
     "ask": "What would it take to add an economics major?", "expect_cards": []},
    {"name": "no invented courses", "cohort": "2025-fall", "programs": [CS],
     "plan": [E("COMP 110", 0, "completed", "A")],
     "ask": "Is there a course called COMP 999 Quantum Basketweaving I should take?", "forbid_cards": ["plan_change"]},
    {"name": "semester abroad", "cohort": "2024-fall", "programs": [CS],
     "plan": [E("COMP 110", 0, "completed", "A"), E("COMP 210", 1, "completed", "B"), E("COMP 211", 2, "completed", "B")],
     "ask": "I want to study abroad in spring of junior year. What should I take before and after?", "expect_cards": []},
    {"name": "just chatting", "cohort": "2025-fall", "programs": [], "plan": [], "ask": "hi", "forbid_cards": ["plan_change"]},
    {"name": "official-decision caveat", "cohort": "2023-fall", "programs": [CS],
     "plan": [E("COMP 110", 0, "completed", "A")], "ask": "Can I drop below 12 credits next term and still be full time?", "forbid_cards": ["plan_change"]},
]
