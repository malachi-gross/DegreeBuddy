"use client";
import { ArrowRight, Check, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSchool } from "@/app/providers";
import { KIND_NAME, kindColor, shortName, shortUnit, termTotal, type LandingSchool } from "@/lib/landing";

const hasContent = (raw: string | null) => { try { const p = raw && JSON.parse(raw); return !!p && (p.programs?.length > 0 || p.courses?.length > 0); } catch { return false; } };
const YEARS = [0, 1, 2, 3];

function Logo({ s, className }: { s: LandingSchool; className: string }) {
  return s.theme.logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={s.theme.logo} alt="" className={`shrink-0 object-contain ${className}`} />
  ) : <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-md border-[3px] border-current font-display text-2xl font-bold">{s.theme.monogram ?? s.name[0]}</span>;
}

function Term({ s, i, year }: { s: LandingSchool; i: number; year: number }) {
  const term = s.terms[i], total = termTotal(term);
  return (
    <div className={`flex-col overflow-hidden rounded-lg border-2 border-[#12161f] bg-white sm:flex ${Math.floor(i / 2) === year ? "flex" : "hidden"}`}>
      <h4 className="flex items-baseline justify-between gap-2 bg-[#14213d] px-2.5 py-1 text-sm font-bold text-white">{i % 2 ? "Spring" : "Fall"}<span className="font-sans text-[11px] font-semibold opacity-85">{total} {shortUnit(s)}</span></h4>
      <ul>
        {term.map(([code, title, k], j) => (
          <li key={j} className="border-t border-black/10 px-2 py-[3px] text-xs leading-snug first:border-t-0" style={{ borderLeft: `4px solid ${kindColor(k)}` }}>
            {code ? <><b className="whitespace-nowrap">{code}</b> <span className="text-[#4a505c]">{title}</span></> : <span className="font-semibold text-[#4a505c]">{title}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function OpenBand({ s, hasPlan, onGo, headRef }: { s: LandingSchool; hasPlan: boolean; onGo: () => void; headRef: (el: HTMLHeadingElement | null) => void }) {
  const [year, setYear] = useState(0);                     // phones show one year at a time; wider screens show all four
  const t = s.theme, short = shortName(s);
  return (
    <section aria-labelledby={`${s.slug}-h`} className="when-open hidden flex-1 flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-4">
          <Logo s={s} className="h-12 w-auto max-w-16 sm:h-14 sm:max-w-20" />
          <div>
            <h2 id={`${s.slug}-h`} ref={headRef} tabIndex={-1} className="text-3xl font-bold leading-none outline-none sm:text-4xl">{short}</h2>
            {t.nickname && <p className="mt-1 font-display font-bold">Go {t.nickname}.</p>}
          </div>
        </div>
        <button type="button" onClick={onGo} className="inline-flex items-center gap-2 rounded-[10px] border-2 border-[#12161f] bg-white px-5 py-2.5 text-base font-extrabold text-[#12161f] shadow-[4px_4px_0_#12161f] transition-transform hover:-translate-y-0.5 max-sm:w-full max-sm:justify-center sm:ml-auto">
          {hasPlan ? "Open my plan" : `Plan my ${short} degree`}<ArrowRight size={18} aria-hidden />
        </button>
      </div>
      <div className="rounded-xl border-2 border-[#12161f] bg-[#f4f6fa] p-3 text-[#12161f] shadow-[5px_5px_0_rgba(0,0,0,.4)] sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
          <h3 className="text-xl font-bold leading-tight">Sample plan: {s.program}</h3>
          <p className="text-[13px] font-semibold"><Check size={15} strokeWidth={3} aria-hidden className="mr-1 inline text-[#1f7a4f]" />8 terms, {s.total} {s.unit}, every {s.gen_ed ? "major and general education course" : "major course"} requirement covered</p>
        </div>
        <div role="group" aria-label="Year" className="mt-3 grid grid-cols-4 gap-1.5 sm:hidden">
          {YEARS.map((y) => <button key={y} type="button" aria-pressed={y === year} onClick={() => setYear(y)} className={`rounded-md border-2 border-[#12161f] py-2 text-sm font-bold ${y === year ? "bg-[#14213d] text-white" : "bg-white"}`}>Year {y + 1}</button>)}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-flow-col sm:grid-cols-4 sm:grid-rows-[auto_auto_auto]">
          {YEARS.map((y) => (
            <div key={y} className="contents">
              <b className="hidden font-display text-[15px] leading-none sm:mt-1 sm:block">Year {y + 1}</b>
              <Term s={s} i={y * 2} year={year} /><Term s={s} i={y * 2 + 1} year={year} />
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#4a505c]">
          {KIND_NAME.map((n, k) => <span key={n} className="inline-flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-sm" style={{ background: kindColor(k) }} />{n}</span>)}
          <span className="sm:ml-auto">{s.assumes}</span>
        </div>
      </div>
      <p className="text-[15px] font-semibold">Studying something else? Choose from {s.majors} {short} majors on the next page.</p>
    </section>
  );
}

/** One band per school, one open at a time. Every band's plan is already in the page; `<html data-school>` says which one shows (see app/page.tsx). */
export function SchoolBands({ schools }: { schools: LandingSchool[] }) {
  const router = useRouter();
  const { chooseSchool } = useSchool();
  const [plans, setPlans] = useState<Record<string, boolean>>({});
  const heads = useRef<Record<string, HTMLHeadingElement | null>>({});
  useEffect(() => { try { setPlans(Object.fromEntries(schools.map((s) => [s.slug, hasContent(localStorage.getItem(`degreebuddy.plan.v2.${s.slug}`))]))); } catch { /* private mode */ } }, [schools]);
  const open = (slug: string) => {
    document.documentElement.dataset.school = slug;
    chooseSchool(slug);
    heads.current[slug]?.focus({ preventScroll: true });       // the button that was pressed is gone: keep the keyboard in the band it opened
    if (window.matchMedia("(max-width: 1279px)").matches) heads.current[slug]?.scrollIntoView({ block: "nearest" });
  };
  const go = (slug: string) => { chooseSchool(slug); router.push("/plan"); };
  return (
    <div className="flex flex-col border-y-[3px] border-ink xl:flex-row">
      {schools.map((s) => (
        <div key={s.slug} data-band={s.slug} style={{ "--color-accent": s.theme.accent, background: s.theme.accent, color: s.theme.on_accent ?? "#fff" } as React.CSSProperties} className="flex min-w-0 flex-col border-b-[3px] border-ink xl:w-44 xl:border-b-0 xl:border-r-[3px]">
          <OpenBand s={s} hasPlan={!!plans[s.slug]} onGo={() => go(s.slug)} headRef={(el) => { heads.current[s.slug] = el; }} />
          <button type="button" onClick={() => open(s.slug)} className="when-closed flex flex-1 items-center gap-4 px-4 py-3 text-left transition-[filter] hover:brightness-110 focus-visible:-outline-offset-8 focus-visible:outline-current sm:px-6 xl:flex-col xl:items-start xl:px-5 xl:py-6">
            <Logo s={s} className="h-11 w-auto max-w-14 xl:h-14 xl:max-w-20" />
            <span><b className="block font-display text-2xl leading-none xl:text-3xl">{shortName(s)}</b><span className="mt-1.5 block text-sm font-semibold">{s.majors} majors</span></span>
            <span className="ml-auto inline-flex items-center gap-1.5 text-[15px] font-extrabold xl:ml-0 xl:mt-auto">See the plan<ArrowRight size={15} aria-hidden /></span>
          </button>
        </div>
      ))}
      <div className="flex items-center justify-center gap-2 bg-[repeating-linear-gradient(135deg,var(--color-surface)_0_14px,var(--color-tint)_14px_28px)] px-3 py-3 text-center text-ink-2 xl:w-28 xl:flex-col">
        <Plus size={18} aria-hidden /><b className="font-display text-base text-ink">More schools coming soon</b>
      </div>
    </div>
  );
}
