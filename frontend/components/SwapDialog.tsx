"use client";
import { useQuery } from "@tanstack/react-query";
import { LifeBuoy, X } from "lucide-react";
import { useRef } from "react";
import { api } from "@/lib/api";
import { useDialog } from "@/lib/useDialog";
import type { Flex, StudentIn, SwapOption } from "@/lib/types";
import { OfferingChip } from "./OfferingTag";
import { Button } from "./ui";

const FLEX_TEXT: Record<Flex["label"], { name: string; why: string; tone: string }> = {
  critical: { name: "Critical", why: "No replacement found: if this class is full, a requirement is left open.", tone: "bg-bad-tint" },
  watch: { name: "Watch", why: "Only one replacement, or ones an advisor should confirm.", tone: "bg-warn-bg" },
  flexible: { name: "Flexible", why: "Nothing is lost without it, or there are other sure options.", tone: "bg-canvas" },
};

function Option({ o, onUse }: { o: SwapOption; onUse: () => void }) {
  return (
    <li className="rounded-lg border-2 border-ink/20 bg-surface px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong className="text-sm">{o.code}</strong><span className="min-w-0 flex-1 text-sm text-ink-2">{o.title}</span>
        <OfferingChip offering={o.offering} />
        <span className="text-xs font-bold tabular-nums text-ink-2">{o.credits} cr{o.credit_delta ? ` (${o.credit_delta > 0 ? "+" : ""}${o.credit_delta})` : ""}</span>
        <Button variant="accent" onClick={onUse}>Use this instead</Button>
      </div>
      <p className="mt-1 text-xs text-ink-2">{o.certainty === "sure" ? "Counts the same way: your audit is unchanged." : `Check first: ${o.reasons.join(" ")}`}</p>
    </li>
  );
}

/** "I can't get into this class": replacements that were each re-checked against the degree audit. Nothing changes until one is chosen. */
export function SwapDialog({ edition, student, programs, code, onReplace, onClose }: { edition: number; student: StudentIn; programs: string[]; code: string; onReplace: (from: string, to: SwapOption) => void; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(onClose, panel);
  const q = useQuery({ queryKey: ["swaps", edition, code, JSON.stringify(student), programs], queryFn: () => api.swaps(edition, student, programs, code), staleTime: 60_000 });
  const d = q.data;
  return (
    <div role="dialog" aria-modal="true" aria-label={`Replace ${code}`} className="fixed inset-0 z-40 grid place-items-center bg-ink/40 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} tabIndex={-1} className="flex max-h-full w-full max-w-2xl flex-col rounded-xl border-2 border-ink bg-canvas shadow-pop outline-none">
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><LifeBuoy size={18} aria-hidden /></span>
          <div className="flex-1"><h2 className="text-xl font-bold leading-tight">Can&apos;t get into {code}?</h2><p className="mt-0.5 text-sm text-ink-2">Each option below was checked against your degree audit and prerequisites.</p></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4" aria-live="polite">
          {q.isPending && <p className="text-sm text-ink-2">Looking for replacements…</p>}
          {q.error && <p role="alert" className="text-sm font-semibold text-bad">{(q.error as Error).message}</p>}
          {d && d.swaps.length > 0 && <ul className="space-y-2">{d.swaps.map((o) => <Option key={o.code} o={o} onUse={() => { onReplace(code, o); onClose(); }} />)}</ul>}
          {d && d.swaps.length === 0 && <p className="text-sm">{d.message}</p>}
          {d && d.blocked.length > 0 && (
            <details className="text-sm"><summary className="cursor-pointer font-semibold text-ink-2">Why other courses were ruled out</summary>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">{d.blocked.map((b) => <li key={b.code}><strong className="text-ink">{b.code}</strong>: {b.reasons.join(" ")}</li>)}</ul></details>
          )}
        </div>
      </div>
    </div>
  );
}

/** "What if I don't get in?" for a whole term: one label per course. */
export function BackupCheck({ edition, student, programs, term, termLabel, onSwap, onClose }: { edition: number; student: StudentIn; programs: string[]; term: number; termLabel: string; onSwap: (code: string) => void; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(onClose, panel);
  const q = useQuery({ queryKey: ["flex", edition, term, JSON.stringify(student), programs], queryFn: () => api.flexibility(edition, student, programs, term), staleTime: 60_000 });
  const rows = [...(q.data?.courses ?? [])].sort((a, b) => ["critical", "watch", "flexible"].indexOf(a.label) - ["critical", "watch", "flexible"].indexOf(b.label));
  return (
    <div role="dialog" aria-modal="true" aria-label={`Backup check for ${termLabel}`} className="fixed inset-0 z-40 grid place-items-center bg-ink/40 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} tabIndex={-1} className="flex max-h-full w-full max-w-2xl flex-col rounded-xl border-2 border-ink bg-canvas shadow-pop outline-none">
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><LifeBuoy size={18} aria-hidden /></span>
          <div className="flex-1"><h2 className="text-xl font-bold leading-tight">What if I don&apos;t get in? {termLabel}</h2><p className="mt-0.5 text-sm text-ink-2">Which classes you need backups for before registration opens.</p></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4" aria-live="polite">
          {q.isPending && <p className="text-sm text-ink-2">Checking each class…</p>}
          {q.error && <p role="alert" className="text-sm font-semibold text-bad">{(q.error as Error).message}</p>}
          {q.data && rows.length === 0 && <p className="text-sm">No planned classes in this term.</p>}
          {rows.map((r) => {
            const t = FLEX_TEXT[r.label];
            return (
              <div key={r.code} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 border-ink/20 px-3.5 py-2.5 ${t.tone}`}>
                <strong className="text-sm">{r.code}</strong>
                <span className="rounded-md border-2 border-ink bg-surface px-2 py-0.5 text-xs font-bold">{t.name}</span>
                <span className="min-w-0 flex-1 text-xs text-ink-2">{t.why}{r.swaps.length > 0 && ` Backups: ${r.swaps.map((s) => s.code).join(", ")}.`}</span>
                <button onClick={() => onSwap(r.code)} className="text-sm font-bold underline underline-offset-2">See options</button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
