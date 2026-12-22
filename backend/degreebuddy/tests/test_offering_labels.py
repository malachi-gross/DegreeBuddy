import pytest
from degreebuddy.offerings import compute_pattern, describe, term_order
from degreebuddy.offerings.labels import OfferingPattern, term_name

FALLS = [f"{y}-fall" for y in range(2021, 2026)]
SPRINGS = [f"{y}-spring" for y in range(2022, 2027)]
COVERED = FALLS + SPRINGS                    # five falls (2021-2025) and five springs (2022-2026)


def label(offered, covered=COVERED):
    return compute_pattern("X 1", set(offered), covered).label


def test_term_order_sorts_spring_before_fall_of_the_same_year():
    assert sorted(["2026-fall", "2026-spring", "2025-fall"], key=term_order) == ["2025-fall", "2026-spring", "2026-fall"]
    for bad in ("2026", "fall-2026", "2026-summer", "x-fall"):
        with pytest.raises(ValueError):
            term_order(bad)


def test_comp_110_ran_every_term():
    p = compute_pattern("COMP 110", set(COVERED), COVERED)
    assert (p.label, p.fall_count, p.spring_count) == ("every-term", 5, 5)
    assert describe(p) == "Ran in 5 of the last 5 falls and 5 of the last 5 springs"


def test_comp_423_ran_once_in_spring_2026_is_new():
    p = compute_pattern("COMP 423", {"2026-spring"}, COVERED)
    assert p.label == "new" and p.first_seen == "2026-spring"
    assert "First ran in Spring 2026" in describe(p)


def test_comp_487_never_appeared():
    p = compute_pattern("COMP 487", set(), COVERED)
    assert p.label == "no-recent-record" and p.first_seen is None
    assert describe(p).startswith("No sections found")


def test_older_than_the_window_counts_as_no_recent_record():
    cov = [f"{y}-{s}" for y in range(2015, 2027) for s in ("fall", "spring")]
    assert label({"2016-fall", "2017-spring"}, cov) == "no-recent-record"


def test_seasonal_courses():
    assert label(FALLS) == "fall" and label(FALLS + ["2023-spring"]) == "fall"          # one stray spring is allowed
    assert label(SPRINGS) == "spring"
    assert label(FALLS + ["2023-spring", "2024-spring"]) == "sometimes"                 # two springs: not seasonal


def test_four_of_five_in_both_seasons_is_every_term():
    assert label(FALLS[1:] + SPRINGS[:-1]) == "every-term"
    assert label(FALLS[2:] + SPRINGS[:-1]) != "every-term"                              # 3 of 5 falls


def test_rare_is_two_or_fewer_older_runs():
    assert label({"2022-fall", "2024-spring"}) == "rare"
    assert label({"2022-fall", "2023-spring", "2024-fall"}) == "sometimes"


def test_new_needs_older_covered_terms_that_did_not_have_it():
    short = ["2025-fall", "2026-spring"]                    # our data starts here, so "first seen" is only where the data starts
    assert compute_pattern("X 1", {"2025-fall", "2026-spring"}, short).label != "new"
    assert label({"2025-fall", "2026-spring"}) == "new"     # but with five years behind it, a recent first run is new


def test_incomplete_coverage_gives_no_label_instead_of_a_guess():
    p = compute_pattern("X 1", {"2025-fall"}, ["2024-fall", "2025-fall"])      # no spring term covered
    assert p.label is None and describe(p) is None
    assert compute_pattern("X 1", set(), []).label is None


def test_fewer_covered_terms_scale_the_thresholds():
    cov = ["2024-fall", "2025-fall", "2025-spring", "2026-spring"]
    p = compute_pattern("X 1", set(cov), cov)
    assert (p.fall_window, p.spring_window, p.label) == (2, 2, "every-term")
    assert describe(p) == "Ran in 2 of the last 2 falls and 2 of the last 2 springs"


def test_a_term_counts_once_and_uncovered_terms_do_not_count():
    p = compute_pattern("X 1", {"2025-fall", "2035-fall"}, COVERED)     # a term we do not cover is ignored
    assert p.fall_count == 1 and p.last_seen == "2025-fall"


def test_roundtrip_and_wording_never_promises():
    for offered in (set(), {"2026-spring"}, set(FALLS), set(COVERED), {"2022-fall"}):
        p = compute_pattern("X 1", offered, COVERED)
        assert OfferingPattern.from_dict(p.to_dict()) == p
        text = describe(p) or ""
        assert "will" not in text.lower() and "guarantee" not in text.lower()
    assert term_name("2026-spring") == "Spring 2026"
