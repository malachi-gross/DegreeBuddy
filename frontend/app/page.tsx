"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Search, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Wordmark } from "@/components/Brand";
import { useSchool } from "./providers";
import { useMe } from "@/lib/auth";
import { api } from "@/lib/api";
import type { School } from "@/lib/types";

const hasContent = (raw: string | null) => { try { const p = raw && JSON.parse(raw); return !!p && (p.programs?.length > 0 || p.courses?.length > 0); } catch { return false; } };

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
function HeroApp({ school }: { school: School | null }) {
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
        <span className="ml-auto hidden gap-5 text-sm @2xl:flex"><b className="border-b-[3px] border-current">My plan</b><span className="opacity-80">Courses</span><span className="opacity-80">Majors &amp; minors</span></span>
        <span className="ml-auto hidden rounded-full bg-black/15 px-3 py-1 text-xs font-bold @md:block @2xl:ml-4">B.S. Computer Science</span>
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
                <div className="flex justify-between bg-[#14213d] px-2.5 py-1.5 font-display text-sm font-bold text-white"><span>{TERM_LABELS[i]}</span><span className="font-body text-[10px] font-normal opacity-85">{count.perCourse === 1 ? t.length : t.length * count.perCourse + (i % 2)} {count.unit}</span></div>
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
            <b className="font-display text-2xl leading-none">62%</b><span className="text-ink-2">of Computer Science, B.S. · prerequisites checked</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
            {KIND_NAME.map((n, k) => <span key={n} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm" style={{ background: KIND_COLOR[k] }} />{n}</span>)}
          </div>
        </div>
        <aside className="hidden flex-col gap-4 rounded-xl border-2 border-ink p-4 @3xl:flex">
          <b className="font-display text-xl">Degree progress</b>
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 80 80" className="size-20 shrink-0 -rotate-90"><circle cx="40" cy="40" r="32" fill="none" stroke="var(--color-free)" strokeWidth="10" /><circle cx="40" cy="40" r="32" fill="none" stroke="var(--color-ok)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${0.62 * 201} 201`} /></svg>
            <div><b className="font-display text-4xl leading-none">62%</b><div className="mt-1 text-xs text-ink-2">of Computer Science, B.S.</div></div>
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

/** The school row under the hero text. Few schools: a plain row. Many (8+): a slow marquee that stops on hover or focus. */
function SchoolRow({ schools, active, onPreview, onPick, paused }: { schools: School[]; active: string | undefined; onPreview: (slug: string | null) => void; onPick: (slug: string) => void; paused: boolean }) {
  const scroll = schools.length >= 8;
  const chip = (s: School, k?: string) => {
    const t = s.theme, on = s.slug === active;
    return (
      <button key={k ?? s.slug} onClick={() => onPick(s.slug)} onMouseEnter={() => onPreview(s.slug)} onFocus={() => onPreview(s.slug)} aria-pressed={on} tabIndex={k ? -1 : 0} aria-hidden={k ? true : undefined}
        className={`flex shrink-0 items-center gap-2.5 rounded-xl border-2 border-ink py-1.5 pl-1.5 pr-4 text-left transition-colors ${on ? "bg-accent text-accent-ink shadow-[3px_3px_0_var(--color-ink)]" : "bg-surface hover:bg-tint"}`}>
        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg" style={{ background: t.accent, color: t.on_accent }}>
          {t.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={t.logo} alt="" className="size-7 object-contain" />
          ) : <b className="font-display text-lg">{t.monogram ?? s.name[0]}</b>}
        </span>
        <b>{t.short_name ?? s.name}</b>
      </button>
    );
  };
  return (
    <div role="group" aria-label="Schools" onMouseLeave={() => onPreview(null)} onBlur={() => onPreview(null)}
      className={scroll ? "-mx-4 overflow-hidden px-4 py-2 [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)] sm:mx-0" : ""}>
      {scroll ? (
        <div className="flex w-max gap-3 motion-safe:animate-[marquee_45s_linear_infinite] motion-reduce:overflow-x-auto" style={{ animationPlayState: paused ? "paused" : "running" }}>
          {schools.map((s) => chip(s))}{schools.map((s) => chip(s, `dup-${s.slug}`))}
        </div>
      ) : <div className="flex flex-wrap gap-3">{schools.map((s) => chip(s))}</div>}
    </div>
  );
}

export default function Home() {
  const router = useRouter();
  const me = useMe();
  const { school, schools, chooseSchool } = useSchool();
  const [plans, setPlans] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const [pinned, setPinned] = useState<string | null>(null);      // clicked: stays
  const [preview, setPreview] = useState<string | null>(null);    // hovered or focused
  const [cycled, setCycled] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [reduced, setReduced] = useState(false);
  useEffect(() => { if (me.data) router.replace("/plan"); }, [me.data, router]);
  useEffect(() => {
    try { setPlans(Object.fromEntries(schools.map((s) => [s.slug, hasContent(localStorage.getItem(`degreebuddy.plan.v2.${s.slug}`))]))); } catch { /* private mode */ }
  }, [schools]);
  useEffect(() => { setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  const cycling = playing && !reduced && !pinned && !preview && schools.length > 1;
  useEffect(() => {
    if (!cycling) return;
    const id = setInterval(() => setCycled((n) => n + 1), 4500);
    return () => clearInterval(id);
  }, [cycling]);
  const go = (slug: string) => { chooseSchool(slug); router.push(plans[slug] ? "/plan" : "/programs"); };
  const activeSlug = preview ?? pinned ?? (cycling || (playing && !reduced && schools.length > 1 && !pinned) ? schools[cycled % Math.max(schools.length, 1)]?.slug : undefined) ?? school?.slug;
  const active = schools.find((s) => s.slug === activeSlug) ?? school ?? null;
  const short = active?.theme.short_name ?? active?.name ?? null;
  const heroVars = useMemo(() => active ? ({ "--h-accent": active.theme.accent, "--h-ink": active.theme.on_accent ?? "#ffffff", "--h-deep": active.theme.deep ?? "#13294b", "--h-tint": active.theme.tint ?? "#e9eff6" }) as React.CSSProperties : undefined, [active]);
  // the strip under the header (Shell) follows the school shown in the hero
  useEffect(() => {
    if (active?.theme.accent) document.documentElement.style.setProperty("--landing-accent", active.theme.accent);
  }, [active?.theme.accent]);
  useEffect(() => () => { document.documentElement.style.removeProperty("--landing-accent"); }, []);
  const shown = schools.filter((s) => `${s.name} ${s.theme.short_name ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const cols = schools.length <= 2 ? "sm:grid-cols-2" : schools.length <= 6 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5";
  return (
    <main className="pb-6">
      <section className="hero-theme -mx-4 -mt-6 bg-gradient-to-b from-tint to-transparent px-4 pb-14 pt-10 transition-colors duration-500 sm:-mx-8 sm:px-8 sm:pt-14" style={heroVars}>
        <div className="mx-auto grid max-w-[1240px] items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-12">
          <div className="flex flex-col items-start gap-6 text-left">
            <h1 className="text-4xl font-bold leading-[1.03] sm:text-5xl lg:min-h-[3.09em] xl:text-6xl">{short ? `Plan your ${short} degree, term by term.` : "Plan your whole degree, term by term."}</h1>
            <p className="-mt-3 min-h-7 font-display text-xl font-bold text-ink-2">{active?.theme.nickname ? `Go ${active.theme.nickname}.` : ""}</p>
            <p className="max-w-[52ch] text-lg text-ink-2">DegreeBuddy reads your school’s catalog, checks every requirement for your major and builds a schedule that actually works. Free, no account needed.</p>
            {schools.length > 1 && (
              <div className="w-full">
                <div className="mb-2 flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-ink-2">
                  <span>{schools.length} schools</span>
                  {!reduced && <button onClick={() => { setPlaying(!playing); setPinned(null); }} aria-label={playing ? "Pause the school tour" : "Play the school tour"} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-tint">{playing ? <Pause size={12} aria-hidden /> : <Play size={12} aria-hidden />}{playing ? "Pause" : "Play"}</button>}
                </div>
                <SchoolRow schools={schools} active={active?.slug} paused={!cycling} onPreview={setPreview} onPick={(slug) => { setPinned(slug); chooseSchool(slug); }} />
              </div>
            )}
            {active && <button onClick={() => go(active.slug)} className="inline-flex items-center gap-2 rounded-[10px] border-2 border-ink bg-accent px-7 py-4 text-lg font-extrabold text-accent-ink shadow-[4px_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5">{plans[active.slug] ? "Open my plan" : `Plan at ${short}`}<ArrowRight size={18} aria-hidden /></button>}
          </div>
          <div className="min-w-0"><HeroApp school={active} /></div>
        </div>
      </section>

      <section id="pick" aria-labelledby="pick-h" className="mx-auto mb-12 mt-6 max-w-[1160px] scroll-mt-6">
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

      <p className="mx-auto max-w-[1160px] border-t-2 border-ink py-4 text-center text-sm font-bold text-ink-2">Free for students · No account to start · Independent, not an official audit</p>
    </main>
  );
}
