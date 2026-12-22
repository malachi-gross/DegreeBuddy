"use client";
import { Check, TriangleAlert } from "lucide-react";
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
const TERM_LABELS = ["Fall 1", "Spring 1", "Fall 2", "Spring 2", "Fall 3", "Spring 3", "Fall 4", "Spring 4"];
const KIND_COLOR = ["var(--color-accent)", "#d9822b", "#7a5fd0", "#9aa3b2"];
const KIND_NAME = ["Major", "Math and science", "General education", "Elective"];

/** The product itself as the hero: a four-year plan with the degree audit beside it, themed by the chosen school. */
export function HeroApp({ school, programName, doneTerms = 0 }: { school: School | null; programName?: string; doneTerms?: number }) {
  const t = school?.theme;
  const own = school?.sample_plan?.length ? school.sample_plan : null;
  const terms = own ?? GENERIC;
  const generic = !own;
  // how this school counts: a degree is 120 credits, or 34 units at a school that plans in whole courses
  const cal = school?.calendar;
  const perCourse = cal?.default_course_credits ?? 3;
  const unit = cal?.unit_label ?? "credits";
  const count = { total: `${cal?.degree_credits ?? 120} ${unit}`, unit: unit === "credits" ? "cr" : unit, perCourse };
  return (
    <div aria-hidden className="@container mx-auto w-full max-w-[1080px] overflow-hidden rounded-2xl border-2 border-ink bg-surface text-left shadow-[0_0_0_2px_var(--color-ink),10px_10px_0_var(--color-accent)]">
      <div className="flex items-center gap-3 bg-accent px-4 py-3 text-accent-ink @xl:px-6">
        {t?.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.logo} alt="" className={t.logo_kind === "wordmark" ? "h-8 w-auto rounded bg-white px-2 py-1" : "h-9 w-auto"} />
        ) : (
          <span className="grid size-9 place-items-center rounded-md border-[3px] border-current font-display text-xl font-bold">{t?.monogram ?? school?.name[0] ?? "D"}</span>
        )}
        <span className="h-7 w-px bg-current opacity-40" />
        <Wordmark size={22} light ink="var(--color-accent-ink)" paper="var(--color-accent)" tint="var(--color-accent-ink)" className="shrink-0" />
        <span className="ml-auto hidden gap-5 whitespace-nowrap text-sm @2xl:flex"><b className="border-b-[3px] border-current">My plan</b><span className="opacity-80">Courses</span><span className="opacity-80">Majors &amp; minors</span></span>
        <span className="ml-auto hidden max-w-[40%] truncate rounded-full bg-black/15 px-3 py-1 text-xs font-bold @md:block @2xl:ml-4">{programName ?? "B.S. Computer Science"}</span>
      </div>
      <div className="grid gap-6 p-4 @xl:p-6 @3xl:grid-cols-[1fr_260px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <b className="font-display text-2xl">Your four-year plan</b>
            <span className="text-sm text-ink-2">{count.total} · on track for Spring 2029</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 @xl:grid-cols-4">
            {terms.map((t, i) => (
              <div key={i} className={`overflow-hidden rounded-lg border-2 border-ink ${i >= 4 ? "hidden @xl:block" : ""}`}>
                <div className="flex justify-between bg-[#14213d] px-2.5 py-1.5 font-display text-sm font-bold text-white"><span>{TERM_LABELS[i]}{i < doneTerms && <Check size={11} strokeWidth={3} aria-hidden className="ml-1 inline" />}</span><span className="font-body text-[10px] font-normal opacity-85">{count.perCourse === 1 ? t.length : t.length * count.perCourse + (i % 2)} {count.unit}</span></div>
                <div style={{ minHeight: 168 }}>
                {t.map(([code, title, kind], j) => (
                  <div key={j} className="border-t border-ink/15 bg-surface px-2.5 py-1.5" style={{ borderLeft: `5px solid ${KIND_COLOR[kind]}` }}>
                    <div className="text-xs font-extrabold leading-tight">{generic || !code ? title : code}</div>
                    {!generic && code && <div className="truncate text-[11px] leading-tight text-ink-2">{title}</div>}
                  </div>
                ))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3 rounded-lg border-2 border-ink px-3 py-2 text-xs font-semibold @3xl:hidden">
            <b className="font-display text-2xl leading-none">62%</b><span className="text-ink-2">of {programName ?? "Computer Science, B.S."} · prerequisites checked</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
            {KIND_NAME.map((n, k) => <span key={n} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm" style={{ background: KIND_COLOR[k] }} />{n}</span>)}
          </div>
        </div>
        <aside className="hidden flex-col gap-4 rounded-xl border-2 border-ink p-4 @3xl:flex">
          <b className="font-display text-xl">Degree progress</b>
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 80 80" className="size-20 shrink-0 -rotate-90"><circle cx="40" cy="40" r="32" fill="none" stroke="var(--color-free)" strokeWidth="10" /><circle cx="40" cy="40" r="32" fill="none" stroke="var(--color-ok)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${0.62 * 201} 201`} /></svg>
            <div><b className="font-display text-4xl leading-none">62%</b><div className="mt-1 text-xs text-ink-2">of {programName ?? "Computer Science, B.S."}</div></div>
          </div>
          {[["Major core", 78, "var(--color-ok)"], ["General education", 41, "var(--color-part)"], ["Minor", 18, "var(--color-unk)"]].map(([l, v, c]) => (
            <div key={l as string}>
              <div className="flex items-baseline justify-between text-xs font-semibold"><span>{l}</span><b className="text-sm">{v}%</b></div>
              <div className="mt-1 h-2.5 rounded-[3px] border-2 border-ink"><div className="h-full" style={{ width: `${v}%`, background: c as string }} /></div>
            </div>
          ))}
          <div className="mt-1 flex flex-col gap-1.5 border-t-2 border-ink/15 pt-3 text-xs font-semibold">
            <span className="flex items-center gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-ok text-white"><Check size={12} strokeWidth={3} /></span>Prerequisites checked</span>
            <span className="flex items-center gap-2"><TriangleAlert size={18} className="shrink-0 text-part" />1 course to confirm with your advisor</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
