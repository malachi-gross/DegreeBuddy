"use client";
import { ChevronDown, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { headline, holdback, nextSteps, tally, tallyAudit, toConfirm } from "@/lib/audit";
import type { Audit, PoolRequest, SectionResult } from "@/lib/types";
import { StatusChip } from "../ui";
import { Requirement } from "./Requirement";
import { Legend, SegBar } from "./SegBar";
import { TrustNote } from "./Trust";

const rank = (s: SectionResult) => ({ unsatisfied: 0, partial: 1, unknown: 2, satisfied: 3, not_applicable: 4 })[s.status];

function SectionCard({ s, low, onFill, defaultOpen, focus }: { s: SectionResult; low: boolean; onFill: (p: PoolRequest) => void; defaultOpen: boolean; focus?: boolean }) {
  const [open, setOpen] = useState(defaultOpen || !!focus);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { if (focus) ref.current?.scrollIntoView({ block: "center" }); }, [focus]);
  const t = tally(s);
  return (
    <section ref={ref} className={`rounded-lg border-2 border-ink bg-surface p-4 ${focus ? "shadow-pop" : ""}`}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left">
        <span><span className="text-base font-semibold">{s.name}</span>
          {s.credits_stated && <span className="ml-2 whitespace-nowrap text-xs text-ink-2">{s.credits_stated[1] && s.credits_stated[1] !== s.credits_stated[0] ? `${s.credits_stated[0]}–${s.credits_stated[1]}` : s.credits_stated[0]} credits</span>}</span>
        <span className="flex items-center gap-2">{!low && <StatusChip status={s.status} basis={s.basis} />}<ChevronDown size={18} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden /></span>
      </button>
      {!low && <div className="mt-2.5"><SegBar t={t} label={`${s.name} progress`} /></div>}
      {open && <div className="mt-3.5"><Requirement n={{ ...s, label: null }} onFill={onFill} title={s.name} /></div>}
    </section>
  );
}

function Tile({ s, low, onFill }: { s: SectionResult; low: boolean; onFill: (p: PoolRequest) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={`rounded-lg border-2 border-ink bg-surface p-4 ${open ? "sm:col-span-2 lg:col-span-3" : ""}`}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left">
        <span className="flex items-start justify-between gap-2"><span className="font-semibold leading-snug">{s.name}</span>{!low && <StatusChip status={s.status} basis={s.basis} />}</span>
        {!low && <span className="mt-2.5 block"><SegBar t={tally(s)} label={`${s.name} progress`} /></span>}
      </button>
      {open && <div className="mt-3.5"><Requirement n={{ ...s, label: null }} onFill={onFill} title={s.name} /></div>}
    </section>
  );
}

export default function Detail({ audits, names, urls, kinds, initial, section, onClose, onFill }: {
  audits: Audit[]; names: Record<string, string>; urls: Record<string, string | undefined>; kinds: Record<string, string | null>; initial: string; section?: string; onClose: () => void; onFill: (p: PoolRequest) => void;
}) {
  const [slug, setSlug] = useState(initial);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  const a = audits.find((x) => x.slug === slug) ?? audits[0];
  if (!a) return null;
  const grid = kinds[a.slug] === "gen_ed";
  const secs = a.sections.filter((s) => s.status !== "not_applicable");
  const sorted = grid ? secs : [...secs].sort((x, y) => rank(x) - rank(y));
  const steps = nextSteps(a), confirm = toConfirm(a), unmet = a.constraints.filter((c) => c.status === "unsatisfied");
  const t = tallyAudit(a), low = a.trust === "low";
  const pctDone = headline(a), held = holdback(a);
  return (
    <div className="fixed inset-0 z-40 bg-ink/40 p-2 sm:p-5" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Full audit: ${names[a.slug] ?? a.slug}`} className="mx-auto flex h-full max-w-6xl flex-col rounded-xl bg-canvas border-2 border-ink shadow-pop">
        <div className="flex flex-wrap items-center gap-2 px-5 pt-4 sm:px-7">
          <div role="tablist" aria-label="Programs" className="flex min-w-0 flex-1 flex-wrap gap-1 rounded-lg border-2 border-ink bg-surface p-1.5">
            {audits.map((x) => <button key={x.slug} role="tab" aria-selected={x.slug === a.slug} onClick={() => setSlug(x.slug)}
              className={`max-w-[16rem] truncate rounded-md px-3.5 py-1.5 text-sm font-semibold ${x.slug === a.slug ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-canvas"}`}>{names[x.slug] ?? x.slug}</button>)}
          </div>
          <button onClick={onClose} aria-label="Close audit" className="rounded-lg border-2 border-ink bg-surface p-2.5 hover:bg-tint"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-4 sm:px-7">
          <header>
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{names[a.slug] ?? a.slug}</h2>{!low && <StatusChip status={a.status} />}</div>
            <TrustNote trust={a.trust} url={urls[a.slug]} className="mt-2" />
            {!low && <div className="mt-3 flex max-w-2xl items-center gap-4"><div className="min-w-0 flex-1"><SegBar t={t} label="Overall progress" tall /><Legend t={t} /></div><span className="font-display text-4xl font-bold tabular-nums" aria-label={`${pctDone} percent complete or planned`}>{pctDone}%</span></div>}
            {!low && held && <p role="note" className="mt-3 max-w-2xl rounded-lg border-2 border-part bg-warn-bg px-3 py-2 text-sm">{held}</p>}
            {a.credits_required && <p className="mt-2 text-sm text-ink-2">The catalog states a {a.credits_required}-credit total; {a.credits_counted} credits are counted in the requirements listed below.</p>}
            {Object.entries(a.alternatives).map(([g, v]) => <p key={g} className="mt-1 text-sm text-ink-2">Best-fit option: <strong>{v.chosen}</strong>. Other options: {Object.entries(v.tracks).filter(([k]) => k !== v.chosen).map(([k, x]) => x.percent == null ? k : `${k} (${Math.round(x.percent)}%)`).join("; ") || "none"}</p>)}
          </header>

          {unmet.length > 0 && <div role="alert" className="rounded-lg border-2 border-warn-ink bg-bad-bg px-4 py-3 text-sm text-warn-ink"><strong>Program rules not met:</strong><ul className="list-disc pl-5">{unmet.map((c, i) => <li key={i}>{c.text}</li>)}</ul></div>}

          {steps.length > 0 && (
            <section className="rounded-lg border-2 border-ink bg-surface p-4">
              <h3 className="mb-2.5 text-lg font-bold">Next steps</h3>
              <ol className="space-y-1.5">{steps.slice(0, 8).map((s, i) => (
                <li key={i} className="flex items-start gap-2 text-sm"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-ink" aria-hidden>{i + 1}</span>
                  <span>{s.pool ? <button onClick={() => onFill(s.pool!)} className="text-left underline-offset-2 hover:underline">{s.text}</button> : s.text}<span className="text-ink-2"> · {s.where}</span></span></li>
              ))}</ol>
              {steps.length > 8 && <p className="mt-2 text-xs text-ink-2">and {steps.length - 8} more in the sections below.</p>}
            </section>
          )}

          <div className={grid ? "grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3" : `grid items-start gap-3 ${sorted.length > 1 ? "lg:grid-cols-2" : ""}`}>
            {sorted.map((s, i) => grid ? <Tile key={i} s={s} low={low} onFill={onFill} /> : <SectionCard key={i} s={s} low={low} onFill={onFill} defaultOpen={s.status !== "satisfied"} focus={!!section && s.name === section && a.slug === initial} />)}
          </div>

          {a.optional_sections.length > 0 && <p className="text-sm text-ink-2">Also in the catalog, not required: {a.optional_sections.map((s) => s.name).join("; ")}.</p>}

          {confirm.length > 0 && (
            <details className="rounded-lg border-2 border-ink bg-surface p-4">
              <summary className="cursor-pointer text-base font-semibold">Things to confirm with your advisor ({confirm.length})</summary>
              <p className="mt-1 text-xs text-ink-2">DegreeBuddy cannot check these automatically. It never counts them as done.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{confirm.map((c, i) => <li key={i}>{c}</li>)}</ul>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
