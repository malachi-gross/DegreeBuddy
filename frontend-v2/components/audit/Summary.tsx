"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { nextSteps, tallyAudit } from "@/lib/audit";
import type { Audit, PoolRequest } from "@/lib/types";
import { StatusChip, Card } from "../ui";
import { Legend, SegBar } from "./SegBar";

const progress = (t: ReturnType<typeof tallyAudit>) => { const sum = t.done + t.inprog + t.planned + t.unknown + t.missing; return sum ? (100 * (t.done + t.inprog + t.planned)) / sum : 0; };

export default function Summary({ audits, names, tracked, loading, error, onOpen, onFill }: {
  audits: Audit[]; names: Record<string, string>; tracked: string[]; loading: boolean; error: string | null;
  onOpen: (slug: string) => void; onFill: (p: PoolRequest) => void;
}) {
  return (
    <Card>
      <h2 className="mb-3.5 text-lg font-semibold">Degree progress</h2>
      {tracked.length === 0 && <p className="mb-3 rounded-lg border-2 border-part bg-[#fff1e4] px-3.5 py-3 text-sm">Pick a major or minor on the <Link className="font-semibold underline" href="/programs">Programs</Link> page to see what is left.</p>}
      {error && <p role="alert" className="mb-3 text-sm text-warn-ink">{error}</p>}
      {loading && audits.length === 0 && <p className="text-sm text-ink-2">Checking your plan…</p>}
      <div className="space-y-5">
        {audits.map((a) => {
          const t = tallyAudit(a), steps = nextSteps(a, 3);
          return (
            <div key={a.slug}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <h3 className="min-w-0 text-[15px] font-semibold leading-snug">{names[a.slug] ?? a.slug}</h3>
                <span className="flex shrink-0 items-center gap-2">{t.done + t.inprog + t.planned > 0 && <span className="text-xl font-bold tabular-nums" aria-label={`${Math.round(progress(t))} percent complete or planned`}>{Math.round(progress(t))}%</span>}<StatusChip status={a.status} /></span>
              </div>
              <SegBar t={t} label={`${names[a.slug] ?? a.slug} progress`} />
              <Legend t={t} />
              {steps.length > 0 && (
                <ol className="mt-3 space-y-1.5">
                  {steps.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-[13px] leading-snug">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-ink" aria-hidden>{i + 1}</span>
                      {s.pool ? <button onClick={() => onFill(s.pool!)} className="text-left underline-offset-2 hover:underline">{s.text}</button> : <span>{s.text}</span>}
                    </li>
                  ))}
                </ol>
              )}
              <button onClick={() => onOpen(a.slug)} className="mt-3 inline-flex items-center gap-1 rounded-lg border-2 border-ink bg-white px-3.5 py-1.5 text-sm font-bold hover:bg-tint">
                Full audit <ArrowRight size={14} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
