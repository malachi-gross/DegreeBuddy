"use client";
import { Check, ClipboardPaste, Search, Sparkles, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useDialog } from "@/lib/useDialog";
import type { ProgramSummary as Program, School } from "@/lib/types";
import { Wordmark } from "./Brand";
import { Select } from "./controls";
import { HeroApp } from "./HeroApp";
import { Button } from "./ui";

/** First visit to a school: a full-page welcome. Set the start term, pick what you study, then import what you have taken or let Auto-plan build the rest. Skippable; nothing here is permanent. */
export default function WelcomePage({ school, programs, tracked, onToggle, entry, seasons, onEntry, onAutoPlan, onImport, onClose }: {
  school: School | null; programs: Program[]; tracked: string[]; onToggle: (slug: string) => void;
  entry: { year: number; season: string }; seasons: string[]; onEntry: (e: { year: number; season: string }) => void;
  onAutoPlan: () => void; onImport: () => void; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(onClose, panel);
  const [text, setText] = useState("");
  const t = school?.theme;
  const name = t?.short_name ?? school?.name ?? "your school";
  const options = useMemo(() => {
    const all = programs.filter((p) => p.has_rules && p.kind !== "gen_ed");
    const q = text.trim().toLowerCase();
    return (q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all.filter((p) => p.kind === "major")).slice(0, 8);
  }, [programs, text]);
  const names = Object.fromEntries(programs.map((p) => [p.slug, p.name]));
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const years = [...new Set([entry.year, ...Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - 3 + i)])].sort();
  const first = tracked[0] ? names[tracked[0]] : undefined;
  const num = "mr-2 inline-grid size-6 place-items-center rounded-full bg-ink text-xs text-on-ink";
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="fixed inset-0 z-40 overflow-y-auto bg-canvas">
      <div ref={panel} tabIndex={-1} className="flex min-h-full flex-col outline-none">
        <header className="bg-accent text-accent-ink"><div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-8">
          {t?.logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={t.logo} alt={school?.name ?? ""} className={t.logo_kind === "wordmark" ? "h-8 w-auto rounded bg-white px-2 py-1" : "h-9 w-auto"} />
            : <span className="grid size-9 place-items-center rounded-md border-[3px] border-current font-display text-xl font-bold">{t?.monogram ?? name[0]}</span>}
          <span aria-hidden className="h-7 w-px bg-current opacity-40" />
          <Wordmark size={26} light ink="var(--color-accent-ink)" paper="var(--color-accent)" tint="var(--color-accent-ink)" />
          <button onClick={onClose} className="ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold hover:bg-black/15"><X size={15} aria-hidden />Skip for now</button>
        </div></header>
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-10 sm:px-8">
        <div className="grid flex-1 items-start gap-8 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-12 pt-8">
          <div>
            <h1 id="welcome-title" className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">Welcome to DegreeBuddy at {name}</h1>
            <p className="mt-3 text-base text-ink-2">Plan every term, see what each requirement still needs, and catch prerequisite problems before registration. Start with two quick choices. You can change them any time.</p>
            <section aria-labelledby="w1" className="mt-6">
              <h2 id="w1" className="text-sm font-bold"><span className={num}>1</span>When do/did you start?</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                <Select label="Entry term" value={entry.season} onChange={(season) => onEntry({ ...entry, season })} options={seasons.map((n) => ({ value: n, label: cap(n) }))} />
                <Select label="Entry year" value={entry.year} onChange={(year) => onEntry({ ...entry, year })} options={years.map((y) => ({ value: y, label: String(y) }))} />
              </div>
            </section>
            <section aria-labelledby="w2" className="mt-6">
              <h2 id="w2" className="text-sm font-bold"><span className={num}>2</span>What are you studying? <span className="font-medium text-ink-2">Pick one or more majors or minors.</span></h2>
              <label className="mt-2 flex items-center gap-2 rounded-md border-2 border-ink bg-surface px-3.5 py-2.5 focus-within:shadow-pop"><Search size={16} aria-hidden /><span className="sr-only">Search majors and minors</span>
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search majors and minors" className="min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:!outline-none" /></label>
              {tracked.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{tracked.map((s) => <button key={s} onClick={() => onToggle(s)} className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-surface px-2.5 py-1 text-sm font-semibold">{names[s] ?? s}<X size={13} aria-hidden /><span className="sr-only">remove</span></button>)}</div>}
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {options.map((p) => { const on = tracked.includes(p.slug); return (
                  <li key={p.slug}><button onClick={() => onToggle(p.slug)} aria-pressed={on} className={`flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-left text-sm font-semibold ${on ? "bg-ink text-on-ink" : "bg-surface hover:bg-tint"}`}><span className="min-w-0">{p.name}</span>{on && <Check size={15} aria-hidden />}</button></li>
                ); })}
                {options.length === 0 && <li className="px-1 text-sm text-ink-2">No matching program has requirements loaded yet.</li>}
              </ul>
            </section>
            <section aria-labelledby="w3" className="mt-6">
              <h2 id="w3" className="text-sm font-bold"><span className={num}>3</span>Add what you have, or start fresh</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="primary" size="lg" disabled={tracked.length === 0} title={tracked.length === 0 ? "Pick a major or minor first" : undefined} onClick={() => { onClose(); onAutoPlan(); }}><Sparkles size={15} aria-hidden />Build my plan</Button>
                <Button variant="secondary" size="lg" onClick={() => { onClose(); onImport(); }}><ClipboardPaste size={15} aria-hidden />Import courses I&apos;ve taken</Button>
              </div>
              <p className="mt-2 text-xs text-ink-2">Import reads a pasted transcript, degree audit or course list, and Auto-plan fills in the remaining terms. Or <button onClick={onClose} className="font-bold underline underline-offset-2">start with an empty plan</button>.</p>
            </section>
          </div>
          <div className="min-w-0" aria-hidden={false}>
            <HeroApp school={school} programName={first} doneTerms={2} />
            <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
              {[["Imported", "Courses you have taken are marked done and counted right away."], ["Auto-planned", "The remaining terms are filled in around your requirements."], ["Checked", "Prerequisites and requirements are checked as you edit."]].map(([h, d]) => (
                <li key={h} className="rounded-lg border-2 border-ink/20 bg-surface px-3 py-2"><b>{h}</b><p className="mt-0.5 text-xs text-ink-2">{d}</p></li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-2">An example plan: yours is built from your own courses and requirements.</p>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
