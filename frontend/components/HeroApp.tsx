"use client";
import { Check, ChevronDown } from "lucide-react";
import { Wordmark } from "@/components/Brand";
import { KIND_NAME, kindColor, LANDING, shortUnit, termTotal, type LandingSchool } from "@/lib/landing";
import type { School } from "@/lib/types";

// shown when a school has no checked sample plan: made-up course names, no school's
const GENERIC: [string, number][][] = [
  [["Intro to your major", 0], ["Calculus I", 1], ["Writing", 2]],
  [["Core course", 0], ["Calculus II", 1], ["Humanities", 2]],
  [["Core course", 0], ["Statistics", 1], ["Social science", 2]],
  [["Major course", 0], ["Major course", 0], ["Free elective", 3]],
];
const LABELS = ["Fall, year 1", "Spring, year 1", "Fall, year 2", "Spring, year 2"];

/** A picture of the plan page for the welcome dialog: the first two years of the school's checked sample plan. It always says it is a Computer Science sample, whatever the student is choosing. */
export function HeroApp({ school, doneTerms = 0 }: { school: School | null; doneTerms?: number }) {
  const t = school?.theme, own = LANDING.find((s) => s.slug === school?.slug);
  const per = school?.calendar?.default_course_credits ?? 3;
  const terms: LandingSchool["terms"] = own?.terms ?? GENERIC.map((term) => term.map(([title, k]) => ["", title, k, per]));
  const unit = own?.unit ?? school?.calendar?.unit_label ?? "credits", total = own?.total ?? school?.calendar?.degree_credits ?? 120;
  const done = terms.slice(0, doneTerms).reduce((n, x) => n + termTotal(x), 0);
  return (
    <div aria-hidden className="@container mx-auto w-full max-w-[1240px] overflow-hidden rounded-2xl border-2 border-ink bg-surface text-left shadow-[0_0_0_2px_var(--color-ink),10px_10px_0_var(--color-accent)]">
      <div className="flex items-center gap-3 bg-accent px-4 py-3 text-accent-ink @xl:px-6">
        {t?.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.logo} alt="" className={t.logo_kind === "wordmark" ? "h-8 w-auto rounded bg-white px-2 py-1" : "h-9 w-auto"} />
        ) : <span className="grid size-9 place-items-center rounded-md border-[3px] border-current font-display text-xl font-bold">{t?.monogram ?? school?.name[0] ?? "D"}</span>}
        <span className="h-7 w-px bg-current opacity-40" />
        <Wordmark size={22} light ink="var(--color-accent-ink)" paper="var(--color-accent)" tint="var(--color-accent-ink)" className="shrink-0" />
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-md border-2 border-current px-3 py-1.5 text-sm font-bold">{t?.short_name ?? "School"}<ChevronDown size={14} /></span>
      </div>
      <div className="flex flex-col gap-4 p-4 @xl:p-6">
        <div>
          <b className="font-display text-2xl leading-tight">{own ? `Sample: ${own.program}` : "Example outline"}</b>
          <div className="mt-2 flex items-center gap-3 text-sm font-semibold text-ink-2">{done > 0 ? `${done} of ${total} ${unit} done` : `${total} ${unit} over four years`}
            {done > 0 && <span className="h-2.5 w-28 rounded-[3px] border-2 border-ink"><i className="block h-full bg-ok" style={{ width: `${(done / total) * 100}%` }} /></span>}</div>
        </div>
        <div className="grid gap-3 @md:grid-cols-2">
          {terms.slice(0, 4).map((term, i) => (
            <div key={i} className="overflow-hidden rounded-lg border-2 border-ink">
              <div className="flex items-baseline justify-between bg-[#14213d] px-3 py-1.5 font-display text-[15px] font-bold text-white"><span>{LABELS[i]}{i < doneTerms && <Check size={13} strokeWidth={3} className="ml-1.5 inline" />}</span><span className="font-sans text-[11px] opacity-90">{termTotal(term)} {shortUnit({ unit })}</span></div>
              {term.map(([code, title, k], j) => (
                <div key={j} className="border-t border-ink/15 px-3 py-1 text-[13px] first:border-t-0" style={{ borderLeft: `5px solid ${kindColor(k)}` }}>{code ? <><b className="whitespace-nowrap">{code}</b> <span className="text-ink-2">{title}</span></> : <b>{title}</b>}</div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">{KIND_NAME.map((n, k) => <span key={n} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm" style={{ background: kindColor(k) }} />{n}</span>)}</div>
      </div>
    </div>
  );
}
