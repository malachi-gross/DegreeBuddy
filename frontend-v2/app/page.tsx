"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpenCheck, CalendarRange, GraduationCap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSchool } from "./providers";
import { useMe } from "@/lib/auth";
import { api } from "@/lib/api";
import type { School } from "@/lib/types";

const STEPS = [
  { icon: GraduationCap, title: "Pick your school", text: "Every catalog is read in full: courses, majors, minors and their requirements." },
  { icon: BookOpenCheck, title: "Track a major", text: "See each requirement fill in as you add courses, and what is still open." },
  { icon: CalendarRange, title: "Auto-plan the terms", text: "Get a four-year schedule that respects prerequisites, then drag courses to taste." },
];

const hasContent = (raw: string | null) => { try { const p = raw && JSON.parse(raw); return !!p && (p.programs?.length > 0 || p.courses?.length > 0); } catch { return false; } };

function SchoolCard({ s, hasPlan, onPick }: { s: School; hasPlan: boolean; onPick: () => void }) {
  const t = s.theme;
  const programs = useQuery({ queryKey: ["programs", s.published_edition!.id], queryFn: () => api.programs(s.published_edition!.id), staleTime: 10 * 60_000 });
  const majors = programs.data?.filter((p) => p.kind === "major" && p.has_rules).length;
  const dark = t.deep ?? "#16181D";
  return (
    <button onClick={onPick} className="group flex flex-col overflow-hidden rounded-xl border-2 border-ink bg-surface text-left shadow-pop transition-transform hover:-translate-y-0.5">
      <span className="flex h-28 items-center px-6" style={{ background: t.accent, color: t.on_accent }}>
        {t.logo && t.logo_kind === "wordmark" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.logo} alt="" className="h-14 w-auto rounded-md bg-white px-3 py-1.5" />
        ) : t.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.logo} alt="" className="h-16 w-auto" />
        ) : (
          <span className="grid size-14 place-items-center rounded-md border-[3px] border-current font-display text-3xl font-bold">{t.monogram ?? s.name[0]}</span>
        )}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-5">
        <b className="font-display text-2xl">{s.name}</b>
        <span className="text-sm text-ink-2">{majors != null ? `${majors} majors with full requirement audits` : "Loading programs…"}</span>
        <span className="mt-3 inline-flex items-center gap-1.5 font-bold text-[var(--lt)] dark:text-[var(--dk)]" style={{ "--lt": dark, "--dk": `color-mix(in srgb, ${t.accent} 55%, white)` } as React.CSSProperties}>
          {hasPlan ? "Open my plan" : `Plan at ${t.short_name ?? s.name}`}<ArrowRight size={16} aria-hidden className="transition-transform group-hover:translate-x-1" />
        </span>
      </span>
    </button>
  );
}

export default function Home() {
  const router = useRouter();
  const me = useMe();
  const { schools, chooseSchool } = useSchool();
  const [plans, setPlans] = useState<Record<string, boolean>>({});
  useEffect(() => { if (me.data) router.replace("/plan"); }, [me.data, router]);
  useEffect(() => {
    try { setPlans(Object.fromEntries(schools.map((s) => [s.slug, hasContent(localStorage.getItem(`degreebuddy.plan.v2.${s.slug}`))]))); } catch { /* private mode */ }
  }, [schools]);
  return (
    <main className="mx-auto max-w-[1100px] pb-10">
      <section className="grid items-center gap-10 py-8 sm:py-14 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-tint px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-link">Your degree, mapped</p>
          <h1 className="text-4xl font-bold leading-[1.05] sm:text-6xl">Plan your whole degree, term by term.</h1>
          <p className="mt-5 max-w-[52ch] text-lg text-ink-2">DegreeBuddy reads your school’s catalog, checks every requirement for your major, and lays out a schedule that actually works. Free, no account needed to start.</p>
          <a href="#pick" className="mt-7 inline-flex items-center gap-2 rounded-lg bg-[#14213d] px-5 py-3 font-bold text-white shadow-pop transition-transform hover:-translate-y-0.5">Choose your school<ArrowRight size={16} aria-hidden /></a>
        </div>
        <div aria-hidden className="rounded-xl border-2 border-ink bg-surface p-5 shadow-pop">
          <div className="flex items-center justify-between"><b className="font-display text-xl">Requirement check</b><span className="rounded bg-gen px-2 py-0.5 text-xs font-bold">On track</span></div>
          {[["Major core", 78, "var(--color-ok)"], ["General education", 55, "var(--color-part)"], ["Electives", 30, "var(--color-unk)"]].map(([l, v, c]) => (
            <div key={l as string} className="mt-4">
              <div className="mb-1 flex justify-between text-sm font-bold"><span>{l}</span><span className="text-ink-2">{v}%</span></div>
              <div className="h-2.5 rounded-full bg-free"><div className="h-full rounded-full" style={{ width: `${v}%`, background: c as string }} /></div>
            </div>
          ))}
          <div className="mt-5 grid grid-cols-4 gap-1.5 text-center text-[11px] font-bold">
            {["Fall 1", "Spring 1", "Fall 2", "Spring 2"].map((t, i) => <span key={t} className={`rounded px-1 py-2 ${["bg-prog-1", "bg-gen", "bg-prog-2", "bg-prog-3"][i]}`}>{t}</span>)}
          </div>
        </div>
      </section>
      <section id="pick" aria-labelledby="pick-h" className="mb-12 scroll-mt-6">
        <h2 id="pick-h" className="mb-3 text-sm font-bold uppercase tracking-wider text-ink-2">Choose your school</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          {schools.map((s) => <SchoolCard key={s.slug} s={s} hasPlan={!!plans[s.slug]} onPick={() => { chooseSchool(s.slug); router.push(plans[s.slug] ? "/plan" : "/programs"); }} />)}
        </div>
      </section>
      <section aria-labelledby="how" className="mb-10">
        <h2 id="how" className="mb-4 text-sm font-bold uppercase tracking-wider text-ink-2">How it works</h2>
        <ol className="grid gap-5 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-2 border-t-4 border-ink pt-3">
              <span className="flex items-center gap-2 font-display text-xl font-bold"><s.icon size={20} aria-hidden />{i + 1}. {s.title}</span>
              <span className="text-ink-2">{s.text}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
