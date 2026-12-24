"use client";
import { Check, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { matchesProgram } from "@/lib/programSearch";
import type { ProgramSummary as Program } from "@/lib/types";

/** First-run card: choose what to track. Only programs with machine-read rules are offered, so every pick produces a real audit. */
export default function Onboarding({ programs, tracked, onToggle }: { programs: Program[]; tracked: string[]; onToggle: (slug: string) => void }) {
  const [text, setText] = useState("");
  const options = useMemo(() => programs.filter((p) => p.has_rules && p.kind !== "gen_ed" && matchesProgram(p.name, text)).slice(0, 8), [programs, text]);
  const steps = ["Set your starting term", "Pick a major or minor", "Auto-plan the rest"];
  return (
    <section aria-label="Get started" className="mb-5 rounded-xl bg-surface p-5 sm:p-6">
      <h2 className="text-xl font-bold tracking-tight">Start with what you are studying</h2>
      <ol className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
        {steps.map((s, i) => <li key={s} className={`flex items-center gap-2 rounded-md px-3 py-1.5 ${i === 1 ? "bg-accent text-accent-ink" : "bg-canvas text-ink-2"}`}><span className="grid h-5 w-5 place-items-center rounded-full bg-surface/70 text-xs">{i + 1}</span>{s}</li>)}
      </ol>
      <label className="mt-4 flex items-center gap-2 rounded-md bg-canvas px-4 py-2.5">
        <Search size={16} aria-hidden /><span className="sr-only">Search programs</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search majors and minors" className="min-w-0 flex-1 bg-transparent outline-none" />
      </label>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((p) => {
          const on = tracked.includes(p.slug);
          return (
            <li key={p.slug}>
              <button onClick={() => onToggle(p.slug)} aria-pressed={on} className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-sm font-semibold transition-colors ${on ? "bg-ink text-on-ink" : "bg-canvas hover:bg-prog-1"}`}>
                <span className="min-w-0">{p.name}</span>{on && <Check size={16} aria-hidden />}
              </button>
            </li>
          );
        })}
        {options.length === 0 && <li className="px-2 py-3 text-sm text-ink-2">No matching program has requirements loaded yet.</li>}
      </ul>
    </section>
  );
}
