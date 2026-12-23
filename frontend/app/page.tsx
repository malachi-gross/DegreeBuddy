import LandingClient from "@/components/LandingClient";
import { FeatureHighlights, HowItWorks } from "@/components/LandingSections";
import { SchoolBands } from "@/components/SchoolBands";
import { LANDING } from "@/lib/landing";

// Which school is open is one attribute, <html data-school>, read by CSS. The whole page is in the first HTML and needs no API call,
// and a returning student's school is open before the first paint (the script in app/layout.tsx), with no flash of another one.
// The layout and motion of the bands are in globals.css (.band); these rules only say which one is open.
const CSS = LANDING.map((s, i) => {
  const on = [`html[data-school="${s.slug}"]`, ...(i === 0 ? ["html:not([data-school])"] : [])], t = s.theme, accent = t.accent ?? "#4b9cd3";
  const at = (sel: string) => on.map((h) => `${h} ${sel}`).join(","), band = `[data-band="${s.slug}"]`;
  return `${on.join(",")}{--landing-accent:${accent};--landing-accent-ink:${t.on_accent ?? "#fff"};--landing-deep:${t.deep ?? "#13294b"}}`
    + `${at(".landing")}{--color-accent:${accent};--color-accent-ink:${t.on_accent ?? "#fff"};--color-deep:${t.deep ?? "#13294b"}}`
    + `${at(band)}{--grow:1}${at(`${band}>.when-open`)}{--rows:1fr;--show:1;--vis:visible;--wait:.18s;--hide:0s}${at(`${band}>.when-closed`)}{--rows:0fr;--show:0;--vis:hidden;--wait:0s;--hide:.2s}`
    + `${at(`[data-for="${s.slug}"]`)}{display:block}`;
}).join("");

export default function Home() {
  return (
    <main className="landing -mx-4 -mt-6 sm:-mx-8">
      <style href="landing-schools" precedence="high">{CSS}</style>
      <LandingClient />
      <div className="px-4 py-4 text-center sm:px-8 sm:py-5">
        <h1 className="text-balance text-2xl font-bold leading-tight sm:text-4xl">Plan your whole degree, term by term.</h1>
        <p className="mx-auto mt-1.5 max-w-[72ch] text-balance text-[15px] text-ink-2 sm:text-base">Pick your school to see a complete four-year plan, then build your own. Free, no account needed.</p>
      </div>
      <SchoolBands schools={LANDING} />
      <HowItWorks schools={LANDING} />
      <FeatureHighlights schools={LANDING} />
      <p className="mx-4 border-t-2 border-ink py-6 text-center text-sm font-bold text-ink-2 sm:mx-8">Free for students · No account to start · Not an official degree audit</p>
    </main>
  );
}
