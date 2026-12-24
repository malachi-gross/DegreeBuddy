"use client";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { headline, holdback, nextSteps, tally, tallyAudit, total, type Tally } from "@/lib/audit";
import type { Audit, PoolRequest } from "@/lib/types";
import { Button } from "../ui";
import { SegBar } from "./SegBar";
import { TrustNote } from "./Trust";

const KEY = "degreebuddy.progress.collapsed";
const counted = (t: Tally) => t.done + t.inprog + t.planned;
const n1 = (x: number) => String(Math.round(x * 10) / 10);

/** Degree progress across the top of the plan: the headline number, a labelled bar, one chip per requirement and the next steps. */
export default function ProgressBanner({ audits, names, urls, tracked, loading, error, unit, onOpen, onFill }: {
  audits: Audit[]; names: Record<string, string>; urls: Record<string, string | undefined>; tracked: string[]; loading: boolean; error: string | null; unit: string;
  onOpen: (slug: string, section?: string) => void; onFill: (p: PoolRequest) => void;
}) {
  const [slug, setSlug] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { const v = localStorage.getItem(KEY); setCollapsed(v === null ? window.matchMedia("(max-width: 639px)").matches : v === "1"); } catch { /* private mode */ }
  }, []);
  const low0 = audits.every((x) => x.trust === "low");      // nothing tracked: an undecided student still sees general education
  const toggle = () => { const v = !collapsed; setCollapsed(v); try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* private mode */ } };

  if (tracked.length === 0 && (low0 || !audits.length)) {
    return (
      <p className="mb-4 rounded-xl border-2 border-part bg-warn-bg px-4 py-3 text-sm print:hidden">
        Pick a major or minor on the <Link className="font-semibold underline" href="/programs">Programs page</Link> to see your degree progress and what is left.
      </p>
    );
  }
  const a = audits.find((x) => x.slug === slug) ?? audits[0];
  if (!a) {
    return (
      <section aria-label="Degree progress" className="mb-4 rounded-xl bg-surface p-4 shadow-card print:hidden">
        {error ? <p role="alert" className="text-sm text-warn-ink">{error}</p> : <p className="text-sm text-ink-2">{loading ? "Checking your plan…" : "Degree progress will show here."}</p>}
      </section>
    );
  }
  const t = tallyAudit(a), p = headline(a), held = holdback(a, unit), steps = nextSteps(a, 3);
  const name = names[a.slug] ?? a.slug, low = a.trust === "low";      // low: the rules were read badly, so no number, bar or "complete" anywhere
  const secs = a.sections.filter((s) => s.status !== "not_applicable");
  const legend: [string, number, string][] = [["Done", t.done, "bg-ok"], ["In progress", t.inprog, "bg-[#8db3f5]"], ["Planned", t.planned, "bg-[repeating-linear-gradient(45deg,#78cba0,#78cba0_4px,#c5ead8_4px,#c5ead8_8px)]"], ["Needs a look", t.unknown, "bg-unk"], ["Still to do", t.missing, "border border-ink/40"]];

  return (
    <section aria-label="Degree progress" className="mb-4 rounded-xl bg-surface p-4 shadow-card sm:px-6 sm:py-5 print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="mr-2 font-display text-xl font-bold sm:text-2xl">Degree progress</h2>
        {audits.length > 1 && (
          <div role="tablist" aria-label="Programs" className="flex min-w-0 flex-wrap gap-1.5">
            {audits.map((x) => (
              <button key={x.slug} role="tab" aria-selected={x.slug === a.slug} onClick={() => setSlug(x.slug)}
                className={`max-w-[15rem] truncate rounded-lg border-2 px-3 py-1 text-sm font-bold ${x.slug === a.slug ? "border-ink bg-ink text-on-ink" : "border-ink/40 hover:bg-tint"}`}>{names[x.slug] ?? x.slug}</button>
            ))}
          </div>
        )}
        <button onClick={toggle} aria-expanded={!collapsed} className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-bold text-ink-2 hover:bg-tint hover:text-ink">
          {collapsed ? <>Show<ChevronDown size={15} aria-hidden /></> : <>Hide<ChevronUp size={15} aria-hidden /></>}
        </button>
      </div>

      {collapsed ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {!low && <><b className="font-display text-3xl leading-none tabular-nums">{p}%</b>
          <div className="min-w-[8rem] flex-1"><SegBar t={t} label={`${name} progress`} /></div></>}
          <TrustNote trust={a.trust} url={urls[a.slug]} className="basis-full" />
          {steps[0] && <p className="basis-full text-sm sm:basis-auto"><span className="font-bold">Next:</span> {steps[0].text}</p>}
          <Button variant="secondary" size="sm" onClick={() => onOpen(a.slug)}>Full audit<ArrowRight size={14} aria-hidden /></Button>
        </div>
      ) : (
        <div className="mt-4 grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            {!low && <div className="flex flex-wrap items-end gap-x-5 gap-y-1">
              <b className="font-display text-5xl leading-[.9] tabular-nums sm:text-6xl" aria-label={`${p} percent`}>{p}%</b>
              <p className="pb-1 text-sm font-semibold leading-snug text-ink-2">of {name} is done, in progress or planned<br />{n1(counted(t))} of {n1(total(t))} {unit}</p>
            </div>}
            {!low && held && <p role="note" className="rounded-lg border-2 border-part bg-warn-bg px-3 py-2 text-sm">{held}</p>}
            <TrustNote trust={a.trust} url={urls[a.slug]} />
            {!low && <div>
              <ul className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-ink-2">
                {legend.filter(([, v]) => v > 0).map(([l, v, cls]) => (
                  <li key={l} className="flex items-center gap-1.5"><span aria-hidden className={`inline-block size-2.5 rounded-sm ${cls}`} />{l} <b className="text-ink">{n1(v)}</b></li>
                ))}
              </ul>
              <SegBar t={t} label={`${name} progress`} size="lg" />
            </div>}
            <ul aria-label="Requirements" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {secs.map((s, i) => {
                const st = tally(s), done = !low && s.status === "satisfied";
                return (
                  <li key={i}>
                    <button onClick={() => onOpen(a.slug, s.name)} className={`flex w-full flex-col gap-1.5 rounded-lg border-2 bg-surface px-3 py-2 text-left hover:bg-tint ${done ? "border-ok" : "border-ink"}`}>
                      <span className="flex items-center justify-between gap-2 text-[13px] font-bold">
                        <span className="flex min-w-0 items-center gap-1">{done && <Check size={14} strokeWidth={3} aria-label="Complete" className="shrink-0 text-ok" />}<span className="truncate">{s.name}</span></span>
                        {!low && <span className="shrink-0 tabular-nums text-ink-2">{n1(counted(st))}/{n1(total(st))}</span>}
                      </span>
                      {!low && <SegBar t={st} label={`${s.name} progress`} size="sm" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="space-y-3 self-start rounded-xl bg-canvas p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-2">Next up</h3>
            {steps.length === 0 ? <p className="text-sm">{low ? "Nothing more that we could read. Check the official catalog page for the rest." : a.status === "satisfied" ? "Everything counted. Check the full audit for anything to confirm." : "Nothing left to schedule. Check the full audit."}</p> : (
              <ol className="space-y-2.5">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-center gap-2.5 text-[13px] leading-snug">
                    <span aria-hidden className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-ink">{i + 1}</span>
                    <span className="min-w-0 flex-1">{s.text}</span>
                    {s.pool && <button onClick={() => onFill(s.pool!)} aria-label={`Find courses: ${s.text}`} title="Find courses for this" className="grid size-8 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface hover:bg-tint"><Plus size={15} aria-hidden /></button>}
                  </li>
                ))}
              </ol>
            )}
            {tracked.length === 0 && <p className="text-sm">Undecided is fine. When you have a major in mind, <Link className="font-semibold underline" href="/programs">track it</Link> or compare a few with What if….</p>}
            <Button variant="secondary" onClick={() => onOpen(a.slug)}>Full audit<ArrowRight size={14} aria-hidden /></Button>
          </div>
        </div>
      )}
    </section>
  );
}
