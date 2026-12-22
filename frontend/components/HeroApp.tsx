"use client";
import { Check, ChevronDown, TriangleAlert } from "lucide-react";
import { Wordmark } from "@/components/Brand";
import type { School } from "@/lib/types";

// The hero's sample plan comes from the school pack (`sample_plan`), never from this file. Kinds: 0 major, 1 math/science, 2 general education, 3 elective.
type Sample = [code: string, title: string, kind: number][][];
// shown when a school has no sample plan of its own: made-up course names, no school's
const GENERIC: Sample = [
  [["", "Intro to your major", 0], ["", "Calculus I", 1], ["", "Writing", 2]],
  [["", "Core course", 0], ["", "Calculus II", 1], ["", "Humanities", 2]],
  [["", "Core course", 0], ["", "Statistics", 1], ["", "Social science", 2]],
  [["", "Major course", 0], ["", "Major course", 0], ["", "Arts", 2]],
  [["", "Major course", 0], ["", "Major course", 0], ["", "Free elective", 3]],
  [["", "Major course", 0], ["", "Major course", 0], ["", "Free elective", 3]],
  [["", "Major course", 0], ["", "Free elective", 3], ["", "Free elective", 3]],
  [["", "Capstone", 0], ["", "Free elective", 3], ["", "Free elective", 3]],
];
const TERM_LABELS = ["Fall 2027", "Spring 2028", "Fall 2028", "Spring 2029"];   // the first two years, as on the real plan page
const KIND_COLOR = ["var(--color-accent)", "#d9822b", "#7a5fd0", "#9aa3b2"];
const KIND_NAME = ["Major", "Math and science", "General education", "Elective"];

/** A picture of the real plan page (header, degree progress, term columns), themed by the chosen school. Every part of it is shown whole: nothing is cropped or truncated. */
export function HeroApp({ school, programName, doneTerms = 0 }: { school: School | null; programName?: string; doneTerms?: number }) {
  const t = school?.theme;
  const own = school?.sample_plan?.length ? school.sample_plan : null;
  const terms = (own ?? GENERIC).slice(0, 4);
  const generic = !own;
  // how this school counts: a degree is 120 credits, or 34 units at a school that plans in whole courses
  const cal = school?.calendar;
  const perCourse = cal?.default_course_credits ?? 3;
  const unit = cal?.unit_label ?? "credits";
  const short = unit === "credits" ? "cr" : unit;
  const total = cal?.degree_credits ?? 120;
  const cap = cal?.light_cap ?? 15;
  const program = programName ?? "Computer Science, B.S.";
  const pct = 38;
  const planned = Math.round((pct / 100) * total);
  const sections: [string, string, number][] = [["Major core", "9/24", 38], ["General education", "11/26", 42], ["Electives", "3/12", 25]];
  return (
    <div aria-hidden className="@container mx-auto w-full max-w-[1240px] overflow-hidden rounded-2xl border-2 border-ink bg-surface text-left shadow-[0_0_0_2px_var(--color-ink),10px_10px_0_var(--color-accent)]">
      <div className="bg-accent text-accent-ink">
        <div className="flex items-center gap-3 px-4 py-3 @xl:px-6">
          {t?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={t.logo} alt="" className={t.logo_kind === "wordmark" ? "h-8 w-auto rounded bg-white px-2 py-1" : "h-9 w-auto"} />
          ) : (
            <span className="grid size-9 place-items-center rounded-md border-[3px] border-current font-display text-xl font-bold">{t?.monogram ?? school?.name[0] ?? "D"}</span>
          )}
          <span className="h-7 w-px bg-current opacity-40" />
          <Wordmark size={22} light ink="var(--color-accent-ink)" paper="var(--color-accent)" tint="var(--color-accent-ink)" className="shrink-0" />
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-md border-2 border-current px-3 py-1.5 text-sm font-bold">{t?.short_name ?? "School"}<ChevronDown size={14} aria-hidden /></span><span className="hidden rounded-md bg-white px-3.5 py-1.5 text-sm font-bold text-[#14213d] @md:block">Sign in</span>
        </div>
        <div className="flex gap-6 bg-black/20 px-4 text-sm font-semibold @xl:px-6">
          <b className="border-b-[3px] border-current py-2.5">My plan</b><span className="py-2.5 opacity-80">Courses</span><span className="py-2.5 opacity-80">Majors &amp; minors</span>
        </div>
      </div>
      <div className="flex flex-col gap-4 p-4 @xl:p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div>
            <b className="font-display text-3xl leading-none">Your four-year plan</b>
            <div className="mt-2 flex items-center gap-3 text-sm font-semibold text-ink-2">{planned} / {total} {unit}<span className="h-2.5 w-28 rounded-[3px] border-2 border-ink"><i className="block h-full bg-accent" style={{ width: `${pct}%` }} /></span></div>
          </div>
          <div className="hidden gap-2 text-sm font-bold @2xl:flex">
            <span className="rounded-lg border-2 border-ink bg-ink px-3.5 py-2 text-surface">Auto-plan</span>
            <span className="rounded-lg border-2 border-ink px-3.5 py-2">What if…</span>
            <span className="rounded-lg border-2 border-ink px-3.5 py-2">Starts Fall 2027</span>
          </div>
        </div>

        <div className="rounded-xl border-2 border-ink p-4 @xl:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <b className="font-display text-2xl">Degree progress</b>
            <span className="rounded-md border-2 border-ink bg-ink px-3 py-1 text-sm font-bold text-surface">{program}</span>
            <span className="hidden rounded-md border-2 border-ink/40 px-3 py-1 text-sm font-bold text-ink-2 @xl:inline">General education</span>
          </div>
          <div className="mt-4 grid items-center gap-5 @3xl:grid-cols-[1fr_300px]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <b className="font-display text-5xl leading-none">{pct}%</b>
                <span className="text-sm text-ink-2">of {program} is done, in progress or planned<br />{planned} of {total} {unit}</span>
              </div>
              <div className="mt-3 h-4 rounded-[4px] border-2 border-ink"><div className="h-full" style={{ width: `${pct}%`, background: "repeating-linear-gradient(135deg, var(--color-ok) 0 5px, color-mix(in srgb, var(--color-ok) 40%, white) 5px 10px)" }} /></div>
              <div className="mt-3 grid gap-2 @md:grid-cols-3">
                {sections.map(([l, f, v]) => (
                  <div key={l} className="rounded-lg border-2 border-ink px-3 py-2">
                    <div className="flex justify-between gap-2 text-xs font-bold"><span>{l}</span><span>{f}</span></div>
                    <div className="mt-1.5 h-2 rounded-[3px] border-2 border-ink"><div className="h-full bg-ok" style={{ width: `${v}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>
            <div className="hidden rounded-lg bg-tint p-4 @3xl:block">
              <div className="text-[11px] font-bold uppercase tracking-wider text-ink-2">Next up</div>
              <ol className="mt-2.5 flex flex-col gap-2.5 text-sm">
                {(generic ? ["Take your next core course", "Take the next math course", "Take a writing course"] : terms[1].slice(0, 3).map(([c, ti]) => `Take ${c || ti}`)).map((l, i) => (
                  <li key={i} className="flex items-center gap-2.5"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">{i + 1}</span>{l}</li>
                ))}
              </ol>
              <span className="mt-3 inline-block rounded-lg border-2 border-ink px-3 py-1.5 text-sm font-bold">Full audit →</span>
            </div>
          </div>
        </div>

        <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-4">
          {terms.map((term, i) => {
            const credits = term.length * perCourse;
            return (
              <div key={i} className={`overflow-hidden rounded-lg border-2 border-ink ${i >= 2 ? "hidden @md:block" : ""}`}>
                <div className="bg-[#14213d] px-3 py-2 text-white">
                  <div className="flex items-baseline justify-between font-display text-base font-bold"><span>{TERM_LABELS[i]}{i < doneTerms && <Check size={12} strokeWidth={3} aria-hidden className="ml-1 inline" />}</span><span className="font-body text-[11px] font-bold opacity-90">{credits} / {cap} {short.toUpperCase()}</span></div>
                  <div className="mt-1.5 h-1.5 rounded-sm bg-white/25"><div className="h-full rounded-sm" style={{ width: `${Math.min(100, (credits / cap) * 100)}%`, background: "var(--color-accent)", filter: "brightness(1.5)" }} /></div>
                </div>
                {term.map(([code, title, kind], j) => (
                  <div key={j} className="border-t border-ink/15 bg-surface px-3 py-2" style={{ borderLeft: `5px solid ${KIND_COLOR[kind]}` }}>
                    <div className="flex items-baseline justify-between gap-2"><b className="text-sm leading-tight">{generic || !code ? title : code}</b><span className="shrink-0 text-xs text-ink-2">{perCourse} {perCourse === 1 ? short.replace(/s$/, "") : short}</span></div>
                    {!generic && code && <div className="mt-0.5 text-xs leading-snug text-ink-2">{title}</div>}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
          {KIND_NAME.map((n, k) => <span key={n} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm" style={{ background: KIND_COLOR[k] }} />{n}</span>)}
          <span className="ml-auto inline-flex items-center gap-1.5"><TriangleAlert size={13} className="text-part" aria-hidden />Prerequisites checked for every course</span>
        </div>
      </div>
    </div>
  );
}
