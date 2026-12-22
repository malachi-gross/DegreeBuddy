"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import { HeroApp } from "@/components/HeroApp";
import { useSchool } from "./providers";
import { useMe } from "@/lib/auth";
import { api } from "@/lib/api";
import type { School } from "@/lib/types";

const hasContent = (raw: string | null) => { try { const p = raw && JSON.parse(raw); return !!p && (p.programs?.length > 0 || p.courses?.length > 0); } catch { return false; } };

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

/** A slim banner under the school cards: these now, more on the way. */
function ComingSoonCard() {
  return (
    <div className="mt-5 flex items-center gap-4 rounded-xl border-2 border-dashed border-ink/50 bg-tint/60 px-5 py-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-dashed border-ink/50 text-ink-2"><Plus size={20} aria-hidden /></span>
      <span><b className="block font-display text-xl">More schools coming soon</b><span className="text-sm text-ink-2">We’re adding more catalogs. Check back soon.</span></span>
    </div>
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
      ) : <div className="flex flex-wrap gap-3">{schools.map((s) => chip(s))}<span className="flex items-center gap-2 rounded-xl border-2 border-dashed border-ink/50 px-4 py-2.5 font-bold text-ink-2"><Plus size={16} aria-hidden />More coming soon</span></div>}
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
  useEffect(() => { if (localStorage.getItem("degreebuddy.school")) setPlaying(false); }, []);   // already chose a school: show it, do not tour the others
  useEffect(() => { setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  const cycling = playing && !reduced && !pinned && !preview && schools.length > 1;
  useEffect(() => {
    if (!cycling) return;
    const id = setInterval(() => setCycled((n) => n + 1), 4500);
    return () => clearInterval(id);
  }, [cycling]);
  const go = (slug: string) => { chooseSchool(slug); router.push("/plan"); };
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
  const cols = schools.length <= 2 ? "sm:grid-cols-2" : schools.length === 3 ? "md:grid-cols-3" : schools.length <= 6 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5";
  return (
    <main className="pb-6">
      <section className="hero-theme -mx-4 -mt-6 bg-gradient-to-b from-tint to-transparent px-4 pb-14 pt-10 transition-colors duration-500 sm:-mx-8 sm:px-8 sm:pt-14" style={heroVars}>
        <div className="mx-auto max-w-[1240px]">
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
            <div className="flex flex-col gap-3">
              <h1 className="text-4xl font-bold leading-[1.03] sm:text-5xl lg:min-h-[3.09em] xl:text-6xl">{short ? `Plan your ${short} degree, term by term.` : "Plan your whole degree, term by term."}</h1>
              <p className="min-h-7 font-display text-xl font-bold text-ink-2">{active?.theme.nickname ? `Go ${active.theme.nickname}.` : ""}</p>
            </div>
            <div className="flex flex-col items-start gap-6 text-left lg:pt-3">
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
          </div>
          <div className="mt-10 min-w-0 sm:mt-12"><HeroApp school={active} /></div>
        </div>
      </section>

      <section id="pick" aria-labelledby="pick-h" className="mx-auto mb-12 mt-6 max-w-[1160px] scroll-mt-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="pick-h" className="text-3xl font-bold sm:text-4xl">Choose your school</h2>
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
        {!q.trim() && <ComingSoonCard />}
        {shown.length === 0 && <p className="mt-4 text-ink-2">No school matches “{q}”.</p>}
      </section>

      <p className="mx-auto max-w-[1160px] border-t-2 border-ink py-4 text-center text-sm font-bold text-ink-2">Free for students · No account to start · Independent, not an official audit</p>
    </main>
  );
}
