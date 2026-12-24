"use client";
import { useQuery } from "@tanstack/react-query";
import { GitCompareArrows, Plus, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { matchesProgram } from "@/lib/programSearch";
import { nextSteps, tallyAudit } from "@/lib/audit";
import type { Audit, ProgramSummary, StudentIn } from "@/lib/types";
import { Button, StatusChip } from "./ui";
import { Legend, SegBar } from "./audit/SegBar";
import { TrustNote } from "./audit/Trust";

const pctOf = (a: Audit) => { const t = tallyAudit(a); const sum = t.done + t.inprog + t.planned + t.unknown + t.missing; return sum ? Math.round((100 * (t.done + t.inprog + t.planned)) / sum) : 0; };
const counted = (a: Audit) => new Set(a.sections.flatMap((s) => s.codes)).size;

function Column({ a, name, url, tracked, onTrack }: { a: Audit; name: string; url?: string; tracked: boolean; onTrack: () => void }) {
  const low = a.trust === "low", t = tallyAudit(a), steps = nextSteps(a, 4), open = a.sections.filter((s) => s.status !== "satisfied" && s.status !== "not_applicable").length;
  return (
    <section className="flex flex-col rounded-xl border-2 border-ink bg-surface p-4">
      <h3 className="font-display text-lg font-bold leading-snug">{name}</h3>
      <TrustNote trust={a.trust} url={url} className="mt-2" />
      {!low && <><div className="mt-2 flex items-center gap-3"><span className="font-display text-4xl font-bold tabular-nums">{pctOf(a)}%</span><StatusChip status={a.status} /></div>
      <p className="text-xs text-ink-2">of this program is done or planned with your current courses</p>
      <div className="mt-3"><SegBar t={t} label={`${name} progress`} /><Legend t={t} /></div></>}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg bg-canvas px-3 py-2"><dt className="text-xs text-ink-2">Your courses that count</dt><dd className="text-lg font-bold">{counted(a)}</dd></div>
        {!low && <div className="rounded-lg bg-canvas px-3 py-2"><dt className="text-xs text-ink-2">Sections still open</dt><dd className="text-lg font-bold">{open}</dd></div>}
      </dl>
      {steps.length > 0 && <><h4 className="mt-3 text-xs font-bold uppercase tracking-wider text-ink-2">Next steps</h4><ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm">{steps.map((s, i) => <li key={i}>{s.text}</li>)}</ol></>}
      <div className="mt-auto pt-4">{tracked ? <span className="text-sm font-bold text-ink-2">Already tracking</span> : <Button variant="accent" onClick={onTrack}><Plus size={15} aria-hidden />Track this program</Button>}</div>
    </section>
  );
}

/** Compare how the courses already in the plan stack up against other majors, without changing what is tracked. */
export default function WhatIf({ edition, student, programs, tracked, trackedAudits, names, onTrack, onClose }: {
  edition: number; student: StudentIn; programs: ProgramSummary[]; tracked: string[]; trackedAudits: Audit[]; names: Record<string, string>; onTrack: (slug: string) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const options = useMemo(() => programs.filter((p) => p.has_rules && (p.kind === "major" || p.kind === "minor") && !picked.includes(p.slug) && matchesProgram(p.name, q)).slice(0, 8), [programs, picked, q]);
  const res = useQuery({ queryKey: ["whatif", edition, picked, JSON.stringify(student)], enabled: picked.length > 0, queryFn: () => api.audit(edition, student, picked), placeholderData: (p) => p });
  const audits = (res.data?.audits ?? []).filter((a) => picked.includes(a.slug));
  const cols = [...trackedAudits.filter((a) => tracked.includes(a.slug)).map((a) => ({ a, tracked: true })), ...audits.map((a) => ({ a, tracked: tracked.includes(a.slug) }))];
  return (
    <div role="dialog" aria-modal="true" aria-label="Compare programs" className="fixed inset-0 z-40 bg-ink/40 p-2 sm:p-5" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="mx-auto flex h-full max-w-6xl flex-col rounded-xl border-2 border-ink bg-canvas shadow-pop">
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4 sm:px-7">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><GitCompareArrows size={18} aria-hidden /></span>
          <div className="flex-1"><h2 className="text-xl font-bold leading-tight">What if I switch?</h2><p className="mt-0.5 text-sm text-ink-2">See how the courses already in your plan would count toward other majors and minors. Nothing changes until you choose Track.</p></div>
          <button onClick={onClose} aria-label="Close" autoFocus className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-7">
          <div>
            <label className="flex items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3.5 py-2.5 focus-within:shadow-pop"><Search size={16} aria-hidden /><span className="sr-only">Find a program to compare</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a major or minor to compare…" className="min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:!outline-none" /></label>
            {q.trim() && (
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {options.map((p) => <li key={p.slug}><button onClick={() => { setPicked([...picked.slice(-2), p.slug]); setQ(""); }} className="w-full rounded-lg bg-surface px-3.5 py-2 text-left text-sm font-semibold hover:bg-tint">{p.name}</button></li>)}
                {options.length === 0 && <li className="px-1 text-sm text-ink-2">No matching program with requirements loaded.</li>}
              </ul>
            )}
            {picked.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{picked.map((s) => <button key={s} onClick={() => setPicked(picked.filter((x) => x !== s))} className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-surface px-2.5 py-1 text-sm font-semibold">{names[s] ?? s}<X size={13} aria-hidden /><span className="sr-only">remove</span></button>)}</div>}
          </div>
          {picked.length === 0 && <p className="rounded-lg border-2 border-dashed border-ink/30 px-4 py-6 text-center text-sm text-ink-2">Search above to add up to three programs. They appear next to what you track now.</p>}
          {res.isFetching && <p role="status" className="text-sm text-ink-2">Checking your courses…</p>}
          {res.error && <p role="alert" className="text-sm text-warn-ink">Could not run the comparison.</p>}
          {cols.length > 0 && (
            <div className={`grid items-stretch gap-3 ${cols.length > 1 ? "md:grid-cols-2" : ""} ${cols.length > 2 ? "xl:grid-cols-3" : ""}`}>
              {cols.map(({ a, tracked: t }) => <Column key={a.slug} a={a} name={names[a.slug] ?? a.slug} url={programs.find((p) => p.slug === a.slug)?.url} tracked={t} onTrack={() => { onTrack(a.slug); setPicked(picked.filter((x) => x !== a.slug)); }} />)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
