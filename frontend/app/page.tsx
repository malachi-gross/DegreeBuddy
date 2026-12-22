import LandingClient from "@/components/LandingClient";
import { FeatureHighlights, HowItWorks } from "@/components/LandingSections";
import { SchoolBands } from "@/components/SchoolBands";
import { LANDING } from "@/lib/landing";

// Which school is open is one attribute, <html data-school>, read by CSS. The whole page is in the first HTML and needs no API call,
// and a returning student's school is open before the first paint (the script below), with no flash of another one.
const slugs = LANDING.map((s) => s.slug);
const PICK = `try{var s=localStorage.getItem("degreebuddy.school");document.documentElement.dataset.school=${JSON.stringify(slugs)}.indexOf(s)<0?${JSON.stringify(slugs[0])}:s}catch(e){document.documentElement.dataset.school=${JSON.stringify(slugs[0])}}`;
const CSS = LANDING.map((s, i) => {
  const on = [`html[data-school="${s.slug}"]`, ...(i === 0 ? ["html:not([data-school])"] : [])], t = s.theme, accent = t.accent ?? "#4b9cd3";
  const at = (sel: string) => on.map((h) => `${h} ${sel}`).join(",");
  return `${on.join(",")}{--landing-accent:${accent}}`
    + `${at(".landing")}{--color-accent:${accent};--color-accent-ink:${t.on_accent ?? "#fff"};--color-deep:${t.deep ?? "#13294b"}}`
    + `${at(`[data-band="${s.slug}"]`)}{flex:1 1 0%}${at(`[data-band="${s.slug}"]>.when-open`)}{display:flex}${at(`[data-band="${s.slug}"]>.when-closed`)}{display:none}`
    + `${at(`[data-for="${s.slug}"]`)}{display:block}`;
}).join("");

export default function Home() {
  return (
    <main className="landing -mx-4 -mt-6 sm:-mx-8">
      <script dangerouslySetInnerHTML={{ __html: PICK }} />
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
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
