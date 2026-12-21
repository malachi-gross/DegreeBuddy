import pytest
from degreebuddy.core.terms import Calendar, DEFAULT_TERMS, TermSpec


def keys(cal, n): return [s.key for s in cal.slots(n)]


def test_fall_start_runs_fall_spring_summer():
    assert keys(Calendar(DEFAULT_TERMS, 2026, "fall"), 7) == ["2026-fall", "2027-spring", "2027-summer", "2027-fall", "2028-spring", "2028-summer", "2028-fall"]


def test_spring_and_summer_starts():
    assert keys(Calendar(DEFAULT_TERMS, 2027, "spring"), 5) == ["2027-spring", "2027-summer", "2027-fall", "2028-spring", "2028-summer"]
    assert keys(Calendar(DEFAULT_TERMS, 2027, "summer"), 4) == ["2027-summer", "2027-fall", "2028-spring", "2028-summer"]


def test_quarter_system_is_just_data():
    q = (TermSpec("fall", 0), TermSpec("winter", 1), TermSpec("spring", 1), TermSpec("summer", 1, True, 0, 9, "summer"))
    assert keys(Calendar(q, 2026, "winter"), 5) == ["2026-winter", "2026-spring", "2026-summer", "2026-fall", "2027-winter"]


def test_regular_horizon_skips_optional_terms():
    cal = Calendar(DEFAULT_TERMS, 2026, "fall")
    assert cal.regular_horizon(8) == 11          # 8 regular terms + 3 summers in between... summers after terms 2,4,6
    cal = Calendar(DEFAULT_TERMS, 2027, "spring")
    assert [s.spec.name for s in cal.slots(cal.regular_horizon(8))].count("summer") >= 3


def test_bad_inputs():
    assert Calendar.from_cohort(DEFAULT_TERMS, "2026-winter") is None      # not a term at this school
    assert Calendar.from_cohort(DEFAULT_TERMS, "nonsense") is None
    with pytest.raises(ValueError):
        Calendar((TermSpec("summer", 1, True),), 2026, "summer")
