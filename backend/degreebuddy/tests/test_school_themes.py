from pathlib import Path
"""Every registered school's colors must be readable: the UI puts text on the accent, on the deep color and on the tint."""
import re
from degreebuddy.schools import all_schools

HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


def lum(h: str) -> float:
    r, g, b = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in (r, g, b)]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: str, b: str) -> float:
    hi, lo = sorted((lum(a), lum(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def test_every_school_theme_is_valid_and_readable():
    for s in all_schools():
        t = s.theme
        assert t.get("accent"), f"{s.slug}: a theme needs at least an accent"
        for k in ("accent", "deep", "on_accent", "tint"):
            if k in t:
                assert HEX.match(t[k]), f"{s.slug}: {k} must be #RRGGBB"
        if "on_accent" in t:
            # 3:1 is the WCAG bar for large or bold text, which is how the accent is used (headers, buttons); UNC's white on Carolina Blue sits right at it
            assert contrast(t["on_accent"], t["accent"]) >= 3.0, f"{s.slug}: text on the accent is hard to read"
        if "deep" in t:
            assert contrast("#FFFFFF", t["deep"]) >= 4.5, f"{s.slug}: white text on the deep color is hard to read"
        if "tint" in t:
            assert contrast("#16181D", t["tint"]) >= 7, f"{s.slug}: dark text on the tint is hard to read"
        assert 0 < len(t.get("monogram", "N")) <= 2 and len(t.get("short_name", "x")) <= 16
        if "logo" in t:
            assert t.get("logo_kind") in ("mark", "wordmark"), f"{s.slug}: logo_kind must be mark or wordmark"
            public = Path(__file__).resolve().parents[3] / "frontend-v2" / "public"
            assert (public / t["logo"].lstrip("/")).is_file(), f"{s.slug}: logo file missing under frontend-v2/public"
