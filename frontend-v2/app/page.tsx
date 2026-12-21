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
    <button onClick={onPick} className="group flex flex-col overflow-hidden rounded-xl border-2 border-ink bg-white text-left shadow-pop transition-transform hover:-translate-y-0.5">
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
        <span className="mt-3 inline-flex items-center gap-1.5 font-bold" style={{ color: dark }}>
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
    <main className="mx-auto max-w-[1000px] pb-10">
      <section className="py-6 sm:py-12">
        <h1 className="max-w-[20ch] text-4xl font-bold leading-[1.05] sm:text-6xl">Plan your whole degree, term by term.</h1>
        <p className="mt-5 max-w-[56ch] text-lg text-ink-2">DegreeBuddy reads your school’s catalog, checks every requirement for your major, and lays out a schedule that actually works. Free, no account needed to start.</p>
      </section>
      <section aria-labelledby="pick" className="mb-12">
        <h2 id="pick" className="mb-3 text-sm font-bold uppercase tracking-wider text-ink-2">Choose your school</h2>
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
