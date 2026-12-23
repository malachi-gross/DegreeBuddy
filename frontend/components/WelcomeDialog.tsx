"use client";
import { ArrowLeft, ArrowRight, Check, ClipboardPaste, Search, Sparkles, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useDialog } from "@/lib/useDialog";
import type { ProgramSummary as Program, School } from "@/lib/types";
import { Wordmark } from "./Brand";
import { Select } from "./controls";
import { HeroApp } from "./HeroApp";
import { Button } from "./ui";

const STEPS = ["Start term", "Your program", "Your courses"];

/** First visit to a school: a full-page welcome, one question at a time. Skippable at any point; nothing here is permanent. */
export default function WelcomePage({ school, programs, tracked, onToggle, entry, seasons, onEntry, canAutoPlan, onAutoPlan, onImport, busy, courseCount, onClose }: {
  school: School | null; programs: Program[]; tracked: string[]; onToggle: (slug: string) => void;
  entry: { year: number; season: string }; seasons: string[]; onEntry: (e: { year: number; season: string }) => void;
  canAutoPlan: boolean; onAutoPlan: () => void; onImport: () => void; busy: boolean; courseCount: number; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  // while the import dialog is open on top of this page, Escape belongs to it
  useDialog(() => { if (!busy) onClose(); }, panel);
  const [step, setStep] = useState(0);
  const imported = courseCount > 0;
  const [text, setText] = useState("");
  const t = school?.theme;
  const name = t?.short_name ?? school?.name ?? "your school";
  const options = useMemo(() => {
    const all = programs.filter((p) => p.has_rules && p.kind !== "gen_ed");
    const q = text.trim().toLowerCase();
    return (q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all.filter((p) => p.kind === "major")).slice(0, 6);
  }, [programs, text]);
  const names = Object.fromEntries(programs.map((p) => [p.slug, p.name]));
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const years = [...new Set([entry.year, ...Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - 3 + i)])].sort();
  const back = step > 0 && <Button variant="secondary" size="lg" onClick={() => setStep(step - 1)}><ArrowLeft size={15} aria-hidden />Back</Button>;
  const choice = "flex w-full items-start gap-3 rounded-xl border-2 border-ink bg-surface px-4 py-3.5 text-left hover:-translate-y-0.5 hover:shadow-pop disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0 disabled:hover:shadow-none";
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
        <div className="mx-auto grid w-full max-w-[1280px] flex-1 items-center gap-10 px-4 py-8 sm:px-8 lg:grid-cols-[minmax(0,480px)_minmax(0,1fr)] lg:gap-14">
          <div>
            <p className="text-sm font-bold text-ink-2" aria-live="polite">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
            <h1 id="welcome-title" className="mt-1 font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-[2.6rem]">
              {step === 0 ? <>Welcome to DegreeBuddy at {name}</> : step === 1 ? "What are you studying?" : imported ? "Now plan the rest" : "Add the courses you have"}
            </h1>
            {step === 0 && (
              <>
                <p className="mt-3 text-base text-ink-2">When do or did you start at {name}?</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Select label="Entry term" value={entry.season} onChange={(season) => onEntry({ ...entry, season })} options={seasons.map((n) => ({ value: n, label: cap(n) }))} />
                  <Select label="Entry year" value={entry.year} onChange={(year) => onEntry({ ...entry, year })} options={years.map((y) => ({ value: y, label: String(y) }))} />
                </div>
                <div className="mt-6"><Button variant="primary" size="lg" onClick={() => setStep(1)}>Next<ArrowRight size={15} aria-hidden /></Button></div>
              </>
            )}
            {step === 1 && (
              <>
                <p className="mt-3 text-base text-ink-2">Pick one or more majors or minors. You can change them later.</p>
                <label className="mt-4 flex items-center gap-2 rounded-md border-2 border-ink bg-surface px-3.5 py-2.5 focus-within:shadow-pop"><Search size={16} aria-hidden /><span className="sr-only">Search majors and minors</span>
                  <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search majors and minors" className="min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:!outline-none" /></label>
                <ul className="mt-2 space-y-1.5">
                  {options.map((p) => { const on = tracked.includes(p.slug); return (
                    <li key={p.slug}><button onClick={() => onToggle(p.slug)} aria-pressed={on} className={`flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-left text-sm font-semibold ${on ? "bg-ink text-on-ink" : "bg-surface hover:bg-tint"}`}><span className="min-w-0">{p.name}</span>{on && <Check size={15} aria-hidden />}</button></li>
                  ); })}
                  {options.length === 0 && <li className="px-1 text-sm text-ink-2">No matching program has requirements loaded yet.</li>}
                </ul>
                {tracked.length > 0 && <p className="mt-3 text-sm font-semibold">Picked: <span className="text-ink-2">{tracked.map((s) => names[s] ?? s).join(", ")}</span></p>}
                <div className="mt-6 flex flex-wrap gap-2">{back}<Button variant="primary" size="lg" disabled={tracked.length === 0} onClick={() => setStep(2)}>Next<ArrowRight size={15} aria-hidden /></Button></div>
              </>
            )}
            {step === 2 && (
              <>
                <p className="mt-3 text-base text-ink-2">{imported ? <><b className="text-ink"><Check size={15} className="mr-1 inline text-ok" aria-hidden />{courseCount} course{courseCount === 1 ? "" : "s"} added to your plan.</b> Auto-plan keeps them and fills the remaining terms around your requirements.</> : "Bring in what you have taken, or let Auto-plan lay out every term."}</p>
                <div className="mt-4 space-y-2.5">
                  {imported ? (
                    <>
                      <button className={choice} disabled={!canAutoPlan} onClick={() => { onClose(); onAutoPlan(); }}><Sparkles size={20} className="mt-0.5 shrink-0" aria-hidden /><span><b className="block">Plan the rest of my degree</b><span className="text-sm text-ink-2">Auto-plan schedules what is left, term by term.</span></span></button>
                      <button className={choice} onClick={onImport}><ClipboardPaste size={20} className="mt-0.5 shrink-0" aria-hidden /><span><b className="block">Import more courses</b><span className="text-sm text-ink-2">Add another transcript or list.</span></span></button>
                    </>
                  ) : (
                    <>
                      <button className={choice} onClick={onImport}><ClipboardPaste size={20} className="mt-0.5 shrink-0" aria-hidden /><span><b className="block">Import courses I&apos;ve taken</b><span className="text-sm text-ink-2">Paste a transcript, degree audit or course list. You can plan the rest right after.</span></span></button>
                      <button className={choice} disabled={!canAutoPlan} onClick={() => { onClose(); onAutoPlan(); }}><Sparkles size={20} className="mt-0.5 shrink-0" aria-hidden /><span><b className="block">Build my plan</b><span className="text-sm text-ink-2">Auto-plan fills every term around your requirements.</span></span></button>
                    </>
                  )}
                </div>
                {!canAutoPlan && <p role="note" className="mt-3 text-sm text-ink-2">Auto-plan is off for your program: we could not read its requirements reliably enough to plan from.</p>}
                <div className="mt-6 flex flex-wrap items-center gap-3">{!imported && back}<button onClick={onClose} className="text-sm font-bold underline underline-offset-2">{imported ? "Go to my plan and finish it myself" : "Start with an empty plan"}</button></div>
              </>
            )}
          </div>
          <div className="hidden min-w-0 lg:block"><HeroApp school={school} doneTerms={step === 2 ? 2 : 0} /></div>
        </div>
      </div>
    </div>
  );
}
