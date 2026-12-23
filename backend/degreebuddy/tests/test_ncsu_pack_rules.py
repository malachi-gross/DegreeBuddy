from types import SimpleNamespace
from degreebuddy.api.student_routes import engine_config


def test_renamed_subjects_come_from_the_pack_not_the_stored_settings():
    cfg = engine_config(SimpleNamespace(slug="ncsu", config={"engine": {"degree_credits": 121}}))
    assert "HESF" in cfg.renamed_subjects["HES"] and cfg.degree_credits == 121
    assert engine_config(SimpleNamespace(slug="somewhere-else", config={})).renamed_subjects == {}
