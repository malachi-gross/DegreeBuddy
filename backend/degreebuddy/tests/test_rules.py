import pytest
from degreebuddy.tests.rule_cases import CASES


@pytest.mark.parametrize("name,fn", CASES, ids=[c[0] for c in CASES])
def test_rule_case(name, fn):
    fn()
