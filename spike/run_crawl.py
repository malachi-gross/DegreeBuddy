"""Usage: python run_crawl.py unc [--limit N]  -> snapshots raw pages under data/<school>/raw/"""
import sys, json, importlib
from pathlib import Path
from core.fetch import PoliteFetcher

ROOT = Path(__file__).parent
SITEMAPS = {"unc": "https://catalog.unc.edu/sitemap.xml"}


def load_adapter(school: str, fetcher: PoliteFetcher):
    sm = fetcher.get(SITEMAPS[school])["text"]
    mod = importlib.import_module(f"schools.{school}.adapter")
    return getattr(mod, f"{school.upper()}Adapter")(sm)


def main():
    school = sys.argv[1]
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
    f = PoliteFetcher(ROOT / "data" / school / "raw")
    a = load_adapter(school, f)
    plan = {"courses": a.course_page_urls(), "programs": a.program_page_urls(), "extra": a.extra_page_urls()}
    print({k: len(v) for k, v in plan.items()}, flush=True)
    failed = []
    for kind, urls in plan.items():
        for i, u in enumerate(urls[:limit]):
            try:
                r = f.get(u)
                if r["status"] != 200:
                    failed.append((u, r["status"]))
            except Exception as e:
                failed.append((u, repr(e)))
            if i % 25 == 0:
                print(kind, i, "/", len(urls), flush=True)
    (ROOT / "data" / school / "crawl_report.json").write_text(json.dumps({"plan": {k: len(v) for k, v in plan.items()}, "failed": failed}, indent=1))
    print("done; failed:", len(failed), flush=True)


if __name__ == "__main__":
    main()
