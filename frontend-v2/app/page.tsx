"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpenCheck, CalendarDays, Check, ClipboardCheck, Download, GraduationCap, MessageCircle, Search, Share2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSchool } from "./providers";
import { useMe } from "@/lib/auth";
import { api } from "@/lib/api";
import type { School } from "@/lib/types";

const STEPS = [
  { icon: GraduationCap, title: "Pick your school", text: "Every catalog is read in full: courses, majors, minors and their requirements." },
  { icon: BookOpenCheck, title: "Track a major", text: "See each requirement fill in as you add courses, and what is still open." },
  { icon: CalendarDays, title: "Auto-plan the terms", text: "Get a four-year schedule that respects prerequisites, then drag courses to taste." },
];

const hasContent = (raw: string | null) => { try { const p = raw && JSON.parse(raw); return !!p && (p.programs?.length > 0 || p.courses?.length > 0); } catch { return false; } };


const FEATURES = [
  { icon: ClipboardCheck, title: "Requirement audit", text: "See what is done, planned and still open, down to each choice and credit count." },
  { icon: Sparkles, title: "Auto-plan", text: "Set your preferences, like a lighter spring, and get a full schedule in seconds." },
  { icon: Download, title: "Import courses", text: "Paste a transcript or a list of codes and we match them to the catalog." },
  { icon: CalendarDays, title: "Calendar export", text: "Download your terms as a calendar file for Google, Apple or Outlook." },
  { icon: Share2, title: "Share a link", text: "Send a read-only copy to an advisor or parent. Revoke it any time." },
  { icon: MessageCircle, title: "Ask your buddy", text: "Ask what to take next. Answers come from your own plan and audit." },
];

const FAQ = [
  ["Is DegreeBuddy an official degree audit?", "No. It reads the published catalog and shows where your courses stand, but only your advisor and your school’s own audit are official. Anything it cannot check is listed for you to confirm."],
  ["Do I need an account?", "Not to start. Your plan saves in your browser. Sign in with your school email to keep it across devices, share a link or ask your buddy questions."],
  ["Does it cost anything?", "No. DegreeBuddy is free for students."],
  ["Which schools are supported?", "Every school listed above, each read in full from its own catalog. More are on the way."],
];

const SAMPLE_TERMS = [
  { label: "Fall 1", cr: 10, courses: ["Intro to Programming", "Calculus I", "Academic Writing"] },
  { label: "Spring 1", cr: 8, courses: ["Data Structures", "Calculus II", "Public Speaking"] },
  { label: "Fall 2", cr: 6, courses: ["Systems Fundamentals", "Intro to Statistics"] },
];
const COURSE_COLORS = ["var(--color-accent)", "#d9822b", "#7a5fd0"];

/** Product picture for the hero: a plan board with a floating audit card, themed by the current school. */
function HeroVisual({ short }: { short: string }) {
  return (
    <div aria-hidden className="relative flex flex-col gap-5 lg:block lg:h-[600px]">
      <div className="absolute inset-x-0 bottom-0 top-5 hidden rounded-[36px] bg-tint lg:block lg:left-6 lg:-right-6" />
      <div className="relative overflow-hidden rounded-2xl border-2 border-ink bg-surface shadow-pop lg:absolute lg:left-0 lg:top-14 lg:w-[88%]">
        <div className="flex items-center gap-3 bg-accent px-4 py-3 text-accent-ink">
          <b className="font-display text-xl">{short}</b>
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] opacity-85">Degree planner</span>
          <span className="ml-auto border-b-[3px] border-current text-sm font-bold">My plan</span>
        </div>
        <div className="p-4">
          <b className="font-display text-xl">Your four-year plan</b>
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            {SAMPLE_TERMS.map((t) => (
              <div key={t.label} className="overflow-hidden rounded-lg border-2 border-ink">
                <div className="flex justify-between bg-[#14213d] px-2.5 py-1.5 font-display text-[13px] font-bold text-white"><span>{t.label}</span><span className="font-body text-[10px] font-normal opacity-90">{t.cr} cr</span></div>
                {t.courses.map((c, i) => (
                  <div key={c} className="border-t border-ink/15 bg-surface px-2 py-1.5 text-[11px] font-semibold leading-tight" style={{ borderLeft: `5px solid ${COURSE_COLORS[i % 3]}` }}>{c}</div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="relative rounded-2xl border-2 border-ink bg-surface p-4 shadow-[5px_5px_0_var(--color-ink)] lg:absolute lg:right-0 lg:top-[352px] lg:w-[270px]">
        <div className="flex items-baseline justify-between"><b className="font-display text-lg">Degree progress</b><span className="text-[11px] font-bold text-ink-2">On track</span></div>
        {[["Major core", 62, "var(--color-ok)"], ["General education", 41, "var(--color-part)"], ["Minor", 18, "var(--color-unk)"]].map(([l, v, c]) => (
          <div key={l as string} className="mt-3">
            <div className="flex items-baseline justify-between text-xs font-semibold"><span>{l}</span><b className="text-base">{v}%</b></div>
            <div className="mt-1 h-2.5 rounded-[3px] border-2 border-ink"><div className="h-full" style={{ width: `${v}%`, background: c as string }} /></div>
          </div>
        ))}
      </div>
      <span className="absolute left-3 top-0 hidden items-center gap-2 rounded-full border-2 border-ink bg-surface py-1.5 pl-2 pr-3.5 text-[13px] font-bold shadow-[3px_3px_0_var(--color-ink)] lg:inline-flex"><span className="grid size-5 place-items-center rounded-full bg-ok text-white"><Check size={12} strokeWidth={3} /></span>Prerequisites checked</span>
      <span className="absolute bottom-6 left-5 hidden rounded-xl bg-[#14213d] px-4 py-3 text-white shadow-[4px_4px_0_var(--color-accent)] lg:block"><span className="block text-[11px] font-bold uppercase tracking-[0.1em] opacity-75">Auto-plan</span><span className="font-display text-xl font-bold">8 terms in 2 seconds</span></span>
    </div>
  );
}

function SchoolCard({ s, hasPlan, onPick }: { s: School; hasPlan: boolean; onPick: () => void }) {
  const t = s.theme;
  const programs = useQuery({ queryKey: ["programs", s.published_edition!.id], queryFn: () => api.programs(s.published_edition!.id), staleTime: 10 * 60_000 });
  const majors = programs.data?.filter((p) => p.kind === "major" && p.has_rules).length;
  const dark = t.deep ?? "#16181D";
  return (
    <button onClick={onPick} className="group flex flex-col overflow-hidden rounded-xl border-2 border-ink bg-surface text-left shadow-pop transition-transform hover:-translate-y-0.5">
      <span className="flex h-28 items-center px-5" style={{ background: t.accent, color: t.on_accent }}>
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
      <span className="flex flex-1 flex-col gap-1 p-4 sm:p-5">
        <b className="font-display text-xl leading-tight sm:text-2xl">{s.name}</b>
        <span className="text-sm text-ink-2">{majors != null ? `${majors} majors audited` : "Loading programs…"}</span>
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
  const { school, schools, chooseSchool } = useSchool();
  const [plans, setPlans] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  useEffect(() => { if (me.data) router.replace("/plan"); }, [me.data, router]);
  useEffect(() => {
    try { setPlans(Object.fromEntries(schools.map((s) => [s.slug, hasContent(localStorage.getItem(`degreebuddy.plan.v2.${s.slug}`))]))); } catch { /* private mode */ }
  }, [schools]);
  const go = (slug: string) => { chooseSchool(slug); router.push(plans[slug] ? "/plan" : "/programs"); };
  const short = school?.theme.short_name ?? school?.name ?? null;
  const shown = schools.filter((s) => `${s.name} ${s.theme.short_name ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const cols = schools.length <= 2 ? "sm:grid-cols-2" : schools.length <= 6 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5";
  return (
    <main className="mx-auto max-w-[1160px] px-1 pb-10">
      <section className="grid items-center gap-10 py-6 sm:py-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
        <div className="flex flex-col gap-5">
          <p className="inline-flex self-start rounded-full bg-tint px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-link">Your degree, mapped</p>
          <h1 className="text-4xl font-bold leading-[1.03] sm:text-6xl">{short ? `Plan your ${short} degree, term by term.` : "Plan your whole degree, term by term."}</h1>
          <p className="max-w-[46ch] text-lg text-ink-2">DegreeBuddy reads your school’s catalog, checks every requirement for your major and lays out a schedule that actually works. Free, no account needed to start.</p>
          {schools.length > 1 && (
            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-ink-2">Choose your school</span>
              <div className="flex flex-wrap items-center gap-2.5">
                {schools.slice(0, 2).map((s) => (
                  <button key={s.slug} onClick={() => chooseSchool(s.slug)} aria-pressed={s.slug === school?.slug}
                    className={`rounded-full border-2 border-ink px-4 py-2 font-bold transition-colors ${s.slug === school?.slug ? "bg-accent text-accent-ink" : "bg-surface hover:bg-tint"}`}>{s.theme.short_name ?? s.name}</button>
                ))}
                {schools.length > 2 && <a href="#pick" className="px-1.5 py-2 font-bold underline-offset-2 hover:underline">+ {schools.length - 2} more ↓</a>}
              </div>
            </div>
          )}
          <div className="mt-1 flex flex-wrap gap-3.5">
            {school && <button onClick={() => go(school.slug)} className="inline-flex items-center gap-2 rounded-[10px] border-2 border-ink bg-accent px-6 py-3.5 text-[17px] font-extrabold text-accent-ink shadow-[4px_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5">{plans[school.slug] ? "Open my plan" : `Plan at ${short}`}<ArrowRight size={18} aria-hidden /></button>}
            <a href="#how" className="rounded-[10px] border-2 border-ink px-5 py-3.5 text-[17px] font-bold hover:bg-tint">See how it works</a>
          </div>
        </div>
        <HeroVisual short={short ?? "DegreeBuddy"} />
      </section>

      <section id="pick" aria-labelledby="pick-h" className="mb-14 mt-4 scroll-mt-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-2">Choose your school</span>
            <h2 id="pick-h" className="text-3xl font-bold sm:text-4xl">{schools.length > 1 ? `${schools.length} schools, each read from its own catalog` : "Your school, read from its own catalog"}</h2>
          </div>
          {schools.length > 6 && (
            <label className="flex min-w-64 items-center gap-2.5 rounded-[10px] border-2 border-ink bg-surface px-3.5 py-2.5">
              <Search size={18} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search schools" aria-label="Search schools" className="w-full bg-transparent outline-none placeholder:text-ink-2" />
            </label>
          )}
        </div>
        <div className={`grid gap-5 ${cols}`}>
          {shown.map((s) => <SchoolCard key={s.slug} s={s} hasPlan={!!plans[s.slug]} onPick={() => go(s.slug)} />)}
        </div>
        {shown.length === 0 && <p className="mt-4 text-ink-2">No school matches “{q}”.</p>}
      </section>

      <div className="mb-12 flex flex-wrap justify-between gap-x-6 gap-y-2 border-y-2 border-ink py-4 text-[15px] font-bold">
        <span>Reads the official catalog</span><span>Free for students</span><span>No account to start</span><span>Independent, not an official audit</span>
      </div>

      <section id="how" aria-labelledby="how-h" className="mb-14 scroll-mt-6">
        <h2 id="how-h" className="mb-5 text-3xl font-bold sm:text-4xl">How it works</h2>
        <ol className="grid gap-6 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-2 border-t-4 border-ink pt-4">
              <span className="grid size-9 place-items-center rounded-full bg-accent font-extrabold text-accent-ink">{i + 1}</span>
              <span className="font-display text-2xl font-bold">{s.title}</span>
              <span className="text-ink-2">{s.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="feat-h" className="mb-14">
        <h2 id="feat-h" className="mb-5 text-3xl font-bold sm:text-4xl">Everything for the four-year plan</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex flex-col gap-2 rounded-xl border-2 border-ink bg-surface p-5">
              <span className="grid size-11 place-items-center rounded-[10px] bg-tint text-link"><f.icon size={22} aria-hidden /></span>
              <b className="font-display text-xl">{f.title}</b>
              <span className="text-[15px] text-ink-2">{f.text}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-14 flex flex-wrap items-center gap-6 rounded-2xl border-2 border-ink bg-tint p-6 sm:px-9 sm:py-8">
        <div className="flex min-w-[260px] flex-1 flex-col gap-2">
          <h2 className="text-2xl font-bold sm:text-3xl">Independent, free and honest about its limits</h2>
          <p className="max-w-[64ch] text-ink-3">DegreeBuddy is not affiliated with or endorsed by {school?.name ?? "any school"}. It never counts a requirement as done unless it can prove it, and it tells you what to confirm with your advisor.</p>
        </div>
        {school && <button onClick={() => go(school.slug)} className="rounded-lg border-2 border-ink bg-accent px-6 py-3 font-extrabold text-accent-ink">Start planning</button>}
      </section>

      <section aria-labelledby="faq-h" className="mb-6">
        <h2 id="faq-h" className="mb-3 text-3xl font-bold sm:text-4xl">Questions</h2>
        {FAQ.map(([q2, a]) => (
          <details key={q2} className="group border-b-2 border-ink py-4">
            <summary className="cursor-pointer text-[17px] font-bold">{q2}</summary>
            <p className="mt-2.5 max-w-[70ch] text-ink-3">{a}</p>
          </details>
        ))}
      </section>
    </main>
  );
}
