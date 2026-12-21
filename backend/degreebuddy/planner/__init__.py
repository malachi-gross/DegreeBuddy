"""Auto-planner: a CP-SAT solver PROPOSES a plan; the rules engine VERIFIES it. Nothing the engine rejects is presented as valid."""
from degreebuddy.planner.options import PlanOptions
from degreebuddy.planner.generate import generate_plan, PlanResult
