"use client";
import { Check, GraduationCap, Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useDialog } from "@/lib/useDialog";
import type { ProgramSummary as Program } from "@/lib/types";
import { Select } from "./controls";
import { Button } from "./ui";

/** First visit to a school: set the starting term and pick what to study before looking at an empty plan. Skippable; nothing here is permanent. */
export default function WelcomeDialog({ schoolName, programs, tracked, onToggle, entry, seasons, onEntry, onAutoPlan, onClose }: {
  schoolName: string; programs: Program[]; tracked: string[]; onToggle: (slug: string) => void;
  entry: { year: number; season: string }; seasons: string[]; onEntry: (e: { year: number; season: string }) => void; onAutoPlan: () => void; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(onClose, panel);
  const [text, setText] = useState("");
  const options = useMemo(() => {
    const all = programs.filter((p) => p.has_rules && p.kind !== "gen_ed");
    const q = text.trim().toLowerCase();
    return (q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all.filter((p) => p.kind === "major")).slice(0, 8);
  }, [programs, text]);
  const names = Object.fromEntries(programs.map((p) => [p.slug, p.name]));
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const years = [...new Set([entry.year, ...Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - 3 + i)])].sort();
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-ink/40 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} tabIndex={-1} className="flex max-h-full w-full max-w-xl flex-col rounded-xl border-2 border-ink bg-canvas shadow-pop outline-none">
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><GraduationCap size={18} aria-hidden /></span>
          <div className="flex-1"><h2 id="welcome-title" className="text-xl font-bold leading-tight">Welcome to your {schoolName} plan</h2><p className="mt-0.5 text-sm text-ink-2">Two quick choices and we can check requirements as you build. You can change both later.</p></div>
          <button onClick={onClose} aria-label="Skip for now" className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section aria-labelledby="w1">
            <h3 id="w1" className="text-sm font-bold"><span className="mr-2 inline-grid size-5 place-items-center rounded-full bg-ink text-xs text-on-ink">1</span>When do/did you start?</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <Select label="Entry term" value={entry.season} onChange={(season) => onEntry({ ...entry, season })} options={seasons.map((n) => ({ value: n, label: cap(n) }))} />
              <Select label="Entry year" value={entry.year} onChange={(year) => onEntry({ ...entry, year })} options={years.map((y) => ({ value: y, label: String(y) }))} />
            </div>
          </section>
          <section aria-labelledby="w2">
            <h3 id="w2" className="text-sm font-bold"><span className="mr-2 inline-grid size-5 place-items-center rounded-full bg-ink text-xs text-on-ink">2</span>What are you studying? <span className="font-medium text-ink-2">Pick one or more majors or minors.</span></h3>
            <label className="mt-2 flex items-center gap-2 rounded-md bg-surface px-3.5 py-2.5 focus-within:shadow-pop"><Search size={16} aria-hidden /><span className="sr-only">Search majors and minors</span>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search majors and minors" className="min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:!outline-none" /></label>
            {tracked.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{tracked.map((s) => <button key={s} onClick={() => onToggle(s)} className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-surface px-2.5 py-1 text-sm font-semibold">{names[s] ?? s}<X size={13} aria-hidden /><span className="sr-only">remove</span></button>)}</div>}
            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {options.map((p) => { const on = tracked.includes(p.slug); return (
                <li key={p.slug}><button onClick={() => onToggle(p.slug)} aria-pressed={on} className={`flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-left text-sm font-semibold ${on ? "bg-ink text-on-ink" : "bg-surface hover:bg-tint"}`}><span className="min-w-0">{p.name}</span>{on && <Check size={15} aria-hidden />}</button></li>
              ); })}
              {options.length === 0 && <li className="px-1 text-sm text-ink-2">No matching program has requirements loaded yet.</li>}
            </ul>
          </section>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t-2 border-ink px-5 py-3">
          <Button variant="secondary" onClick={onClose}>Skip for now</Button>
          {tracked.length > 0 && <Button variant="secondary" onClick={onClose}>Start planning myself</Button>}
          <Button variant="primary" disabled={tracked.length === 0} onClick={() => { onClose(); onAutoPlan(); }}>Build my plan</Button>
        </div>
      </div>
    </div>
  );
}
