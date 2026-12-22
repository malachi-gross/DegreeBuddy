"use client";
import { useQueries } from "@tanstack/react-query";
import { ArrowRight, Plus, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { ProgramSummary, School } from "@/lib/types";

/** "Computer Science Major, B.S." and "Biology (AB)" both read as plain names; the catalogs spell the degree many ways. */
export const plainMajor = (n: string) => n.replace(/ \((AB|BS|BA|AAS)\)/, "").replace(/\s*Major,?\s*B\.[A-Z.]+/, "").replace(/,\s*B\.[A-Z.]+/, "").replace(/\s+Major$/, "");
const POPULAR = ["Computer Science", "Biology", "Economics", "Psychology", "Mechanical Engineering", "Business", "Nursing", "Chemistry", "English"];
const LABELS = ["Fall 1", "Spring 1", "Fall 2", "Spring 2"];
const KIND = ["var(--band)", "#d9822b", "#7a5fd0", "#9aa3b2"];

type Major = { name: string; slug: string };
const majorsOf = (programs: ProgramSummary[] | undefined): Major[] => {
  const seen = new Set<string>(), out: Major[] = [];
  for (const p of programs ?? []) {
    if (p.kind !== "major" || !p.has_rules) continue;
    const name = plainMajor(p.name);
    if (!seen.has(name)) { seen.add(name); out.push({ name, slug: p.slug }); }
  }
  return out;
};
const countMajors = (programs: ProgramSummary[] | undefined) => (programs ?? []).filter((p) => p.kind === "major" && p.has_rules).length;
const popularOf = (all: Major[]) => POPULAR.map((p) => all.find((m) => m.name.toLowerCase().startsWith(p.toLowerCase()))).filter((m): m is Major => !!m).slice(0, 6);
// the school's own sample plan is a computer science plan; any other major shows a labelled generic outline, never invented course codes
const GENERIC: [string, number][][] = [0, 1, 2, 3].map((c) => [["Major course", 0], [c < 2 ? "Math or statistics" : "Major course", c < 2 ? 1 : 0], ["General education", 2], [c < 2 ? "Writing" : "Elective", c < 2 ? 2 : 3]]);

function useCountUp(target: number, key: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(target); return; }
    setN(0);
    const id = setInterval(() => setN((v) => (v + 2 >= target ? (clearInterval(id), target) : v + 2)), 30);
    return () => clearInterval(id);
  }, [target, key]);
  return n;
}

function Preview({ school, major }: { school: School; major: Major | null }) {
  const name = major?.name ?? "";
  const real = /^computer science/i.test(name) && school.sample_plan?.length;
  const terms: [string, number][][] = real ? school.sample_plan!.slice(0, 4).map((t) => t.map(([code, title, k]) => [code || title, k] as [string, number])) : GENERIC;
  const pct = useCountUp(38, `${school.slug}${name}`);
  return (
    <div key={`${school.slug}${name}`} className="shrink-0 rounded-2xl border-2 border-[#12161f] bg-white p-3 text-[#12161f] shadow-[5px_5px_0_rgba(0,0,0,.4)]">
      <div className="flex items-center gap-4">
        <b className="font-display text-3xl leading-none">{pct}%</b>
        <div className="h-3 flex-1 rounded border-2 border-[#12161f]"><div className="h-full transition-[width] duration-1000" style={{ width: `${pct}%`, background: "repeating-linear-gradient(135deg,#3f9d6f 0 5px,#9fd0b7 5px 10px)" }} /></div>
      </div>
      <p className="mt-1.5 text-[13px] font-bold"><span className="font-display text-sm">{name || "Pick a major"}</span> · first two years{real ? "" : " (example outline)"}</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {terms.map((t, i) => (
          <div key={i} className={`overflow-hidden rounded-lg border-2 border-[#12161f] motion-safe:animate-[buddy-rise_.45s_both] ${i >= 2 ? "hidden sm:block" : ""}`} style={{ animationDelay: `${150 + i * 170}ms` }}>
            <div className="bg-[#14213d] px-2 py-0.5 font-display text-[13px] font-bold text-white">{LABELS[i]}</div>
            {t.map(([label, k], j) => (
              <div key={j} className={`whitespace-nowrap border-t border-black/10 px-2 py-1 text-xs ${k === 3 ? "font-semibold text-[#5b6475]" : "font-extrabold"}`} style={{ borderLeft: `4px solid ${KIND[k]}` }}>{label}</div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MajorSearch({ school, majors, selected, onPick }: { school: School; majors: Major[]; selected: Major | null; onPick: (m: Major) => void }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(false), [hi, setHi] = useState(0);
  const id = useId();
  const t = q.trim().toLowerCase();
  const shown = useMemo(() => (t ? majors.filter((m) => m.name.toLowerCase().includes(t)) : popularOf(majors)).slice(0, 6), [majors, t]);
  useEffect(() => setHi(0), [t]);
  const pick = (m: Major) => { onPick(m); setQ(""); setOpen(false); };
  return (
    <div className="relative shrink-0">
      <Search size={18} aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 text-[#12161f]/70" />
      <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, shown.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter" && open && shown[hi]) { e.preventDefault(); pick(shown[hi]); }
          else if (e.key === "Escape") { setOpen(false); }
        }}
        role="combobox" aria-expanded={open} aria-controls={id} aria-label={`Search ${school.theme.short_name ?? school.name} majors`} aria-autocomplete="list" autoComplete="off"
        placeholder={`Search ${school.theme.short_name ?? school.name} majors, e.g. ${popularOf(majors)[1]?.name ?? "Biology"}`}
        className="w-full rounded-xl border-[3px] border-[#12161f] bg-white py-2.5 pl-11 pr-4 text-base font-bold text-[#12161f] shadow-[4px_4px_0_#12161f] outline-none placeholder:text-[#12161f]/55 focus-visible:!outline-none sm:text-lg" />
      {open && shown.length > 0 && (
        <ul id={id} role="listbox" className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border-2 border-[#12161f] bg-white text-[#12161f] shadow-[5px_5px_0_#12161f]">
          {shown.map((m, i) => (
            <li key={m.slug} role="option" aria-selected={i === hi} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(m)} onMouseMove={() => setHi(i)}
              className={`cursor-pointer border-t border-black/10 px-4 py-2.5 font-bold first:border-t-0 ${i === hi ? "bg-[#eef1f6]" : ""}`}>{m.name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Band({ school, active, majors, count, selected, hasPlan, onOpen, onPick, onGo }: {
  school: School; active: boolean; majors: Major[]; count: number; selected: Major | null; hasPlan: boolean; onOpen: () => void; onPick: (m: Major) => void; onGo: () => void;
}) {
  const t = school.theme, short = t.short_name ?? school.name;
  const pop = popularOf(majors);
  const current = selected ?? pop[0] ?? null;
  const style = { "--band": t.accent, background: t.accent, color: t.on_accent ?? "#fff" } as React.CSSProperties;
  const head = (
    <div className="flex items-center gap-3 sm:gap-4">
      {t.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={t.logo} alt="" className="h-10 w-auto max-w-12 shrink-0 object-contain sm:h-14 sm:max-w-[5.5rem] lg:h-16" />
      ) : <span className="grid size-12 shrink-0 place-items-center rounded-md border-[3px] border-current font-display text-2xl font-bold">{t.monogram ?? short[0]}</span>}
      <div className="min-w-0">
        <h2 className="whitespace-nowrap font-display text-2xl font-bold leading-none sm:text-3xl lg:text-4xl">{short}</h2>
        {active
          ? <p className="mt-1 hidden font-display text-base font-bold opacity-90 sm:block">Go {t.nickname}. · {count} majors audited</p>
          : <p className="mt-1 hidden text-sm font-bold opacity-90 sm:block">{count ? `${count} majors audited` : "Loading majors…"}</p>}
      </div>
    </div>
  );
  if (!active) {
    return (
      <div role="button" tabIndex={0} aria-label={`Explore ${school.name}`} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
        style={style} className="flex h-[4.25rem] shrink-0 cursor-pointer flex-col justify-center border-b-[3px] border-ink px-4 transition-[filter] hover:brightness-110 focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-white lg:h-auto lg:flex-1 lg:justify-start lg:border-b-0 lg:border-r-[3px] lg:p-6 lg:p-8">
        {head}
        <ul className="mt-5 hidden flex-col gap-2 text-[15px] font-bold opacity-90 lg:flex">
          {pop.slice(0, 5).map((m) => <li key={m.slug} className="flex items-center gap-2.5"><i aria-hidden className="size-[7px] shrink-0 rounded-full bg-current opacity-70" />{m.name}</li>)}
          {count > 5 && <li className="flex items-center gap-2.5"><i aria-hidden className="size-[7px] shrink-0 rounded-full bg-current opacity-70" />and {count - 5} more…</li>}
        </ul>
        <p className="mt-auto hidden pt-4 text-[15px] font-extrabold opacity-90 lg:block">Explore {short} <ArrowRight size={15} aria-hidden className="inline" /></p>
      </div>
    );
  }
  return (
    <section aria-label={school.name} style={style} className="flex min-h-0 flex-1 flex-col border-b-[3px] border-ink px-4 py-3 md:flex-none md:p-6 lg:flex-[2.5] lg:border-b-0 lg:border-r-[3px]">
      {head}
      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2.5 motion-safe:animate-[buddy-rise_.5s_both] sm:mt-4 sm:gap-3">
        <MajorSearch school={school} majors={majors} selected={current} onPick={onPick} />
        <div className="-mx-4 flex shrink-0 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {pop.map((m) => (
            <button key={m.slug} type="button" aria-pressed={current?.slug === m.slug} onClick={() => onPick(m)}
              className={`shrink-0 rounded-full border-2 px-3 py-1 text-[13px] font-extrabold ${current?.slug === m.slug ? "border-white bg-white text-[#12161f]" : "border-white/85 bg-white/10 hover:bg-white/20"}`}>{m.name}</button>
          ))}
        </div>
        <Preview school={school} major={current} />
        <button type="button" onClick={onGo} className="inline-flex shrink-0 items-center gap-2 self-start rounded-[10px] border-2 border-[#12161f] bg-white px-5 py-2.5 text-base font-extrabold text-[#12161f] shadow-[4px_4px_0_#12161f] transition-transform hover:-translate-y-0.5 sm:px-6">
          {hasPlan ? "Open my plan" : current ? `Plan ${current.name} at ${short}` : `Plan at ${short}`}<ArrowRight size={18} aria-hidden />
        </button>
      </div>
    </section>
  );
}

/** The landing page's whole first screen: one band per school; open one, search or tap a major, see the plan before signing up. */
export function SchoolBands({ schools, initial, plans, onOpen, onGo }: { schools: School[]; initial: string | undefined; plans: Record<string, boolean>; onOpen: (slug: string, byUser: boolean) => void; onGo: (slug: string, program: string | null) => void }) {
  const [open, setOpen] = useState<string | null>(initial ?? null);
  const [sel, setSel] = useState<Record<string, Major>>({});
  const first = useRef(true);
  const programs = useQueries({ queries: schools.map((s) => ({ queryKey: ["programs", s.published_edition?.id], queryFn: () => api.programs(s.published_edition!.id), enabled: !!s.published_edition, staleTime: 10 * 60_000 })) });
  const active = open ?? initial ?? schools[0]?.slug;
  useEffect(() => { if (first.current) { first.current = false; if (active) onOpen(active, false); } }, [active, onOpen]);
  const choose = (slug: string) => { setOpen(slug); onOpen(slug, true); };
  return (
    <div className="flex min-h-0 flex-1 flex-col border-t-[3px] border-ink lg:flex-row">
      {schools.map((s, i) => {
        const majors = majorsOf(programs[i]?.data), count = countMajors(programs[i]?.data);
        const cur = sel[s.slug] ?? null;
        return <Band key={s.slug} school={s} active={s.slug === active} majors={majors} count={count} selected={cur} hasPlan={!!plans[s.slug]} onOpen={() => choose(s.slug)} onPick={(m) => setSel((v) => ({ ...v, [s.slug]: m }))}
          onGo={() => onGo(s.slug, (cur ?? popularOf(majors)[0] ?? null)?.slug ?? null)} />;
      })}
      <div className="flex h-12 shrink-0 items-center justify-center gap-2 bg-[repeating-linear-gradient(135deg,var(--color-surface)_0_14px,var(--color-tint)_14px_28px)] px-3 text-center text-ink-2 lg:h-auto lg:flex-[0.5] lg:flex-col lg:px-4">
        <Plus size={18} aria-hidden />
        <div><b className="font-display text-base text-ink lg:text-xl">More coming soon</b><span className="mt-1 hidden text-sm font-semibold lg:block">We’re adding more catalogs.</span></div>
      </div>
    </div>
  );
}
