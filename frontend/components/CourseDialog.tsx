"use client";
import { useQuery } from "@tanstack/react-query";
import { LifeBuoy, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { api } from "@/lib/api";
import type { Reason } from "@/lib/audit";
import type { PlannedCourse } from "@/lib/plan";
import type { Slot } from "@/lib/types";
import { useDialog } from "@/lib/useDialog";
import { Button } from "./ui";

/** One course in the plan: why it is there, and everything that can be done with it, without dragging. */
export default function CourseDialog({ c, edition, reasons, loading, codes, slots, before, unit, degree, noCredit, onMove, onRemove, onSwap, onClose }: {
  c: PlannedCourse; edition: number; reasons: Reason[]; loading: boolean; codes: string[]; slots: Slot[]; before: string; unit: string; degree: number; noCredit?: string;
  onMove: (term: number) => void; onRemove: () => void; onSwap?: () => void; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(onClose, panel);
  const links = useQuery({ queryKey: ["links", edition, codes.join()], enabled: !c.placeholder && codes.length > 0, queryFn: () => api.links(edition, codes), staleTime: Infinity });
  const later = Object.entries(links.data?.needs ?? {}).filter(([, needs]) => needs.includes(c.code)).map(([code]) => code);
  const name = c.placeholder ? "Free elective" : c.code;
  const act = (fn: () => void) => { onClose(); fn(); };
  return (
    <div role="dialog" aria-modal="true" aria-label={`${name} in your plan`} className="fixed inset-0 z-40 grid place-items-center bg-ink/40 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} tabIndex={-1} className="flex max-h-full w-full max-w-lg flex-col rounded-xl border-2 border-ink bg-canvas shadow-pop outline-none">
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <div className="min-w-0 flex-1"><h2 className="text-xl font-bold leading-tight">{name}</h2>{!c.placeholder && <Link href={`/catalog/${encodeURIComponent(c.code)}`} className="text-sm text-ink-2 underline underline-offset-2">{c.title}</Link>}</div>
          <button onClick={onClose} aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-md border-2 border-transparent hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="space-y-5 overflow-y-auto px-5 py-4">
          <section>
            <h3 className="text-base font-bold">Why is this here?</h3>
            {c.placeholder ? <p className="mt-1 text-sm">An open slot. Your degree needs {degree} {unit}, and your requirements do not fill them all, so you choose this one: a minor, an interest or a class you want to try.</p> : (
              <ul className="mt-1 space-y-1.5 text-sm">
                {reasons.map((r, i) => (
                  <li key={i}>It counts for <strong>{r.requirement}</strong>{r.section !== r.requirement && <> in {r.section}</>}, {r.program.replace(/\.$/, "")}.
                    {r.confirm && <> <span className="text-warn-ink">Confirm this one: {r.confirm}.</span></>}
                    {r.url && <> <a href={r.url} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">See the catalog page</a></>}
                  </li>
                ))}
                {later.length > 0 && <li><strong>{later.join(", ")}</strong> {later.length > 1 ? "need" : "needs"} it first.</li>}
                {noCredit && <li className="text-warn-ink">It earns no credit toward your degree: {noCredit}.</li>}
                {!reasons.length && !later.length && !noCredit && <li>{loading ? "Checking your requirements…" : `It does not fill a requirement you track. It still counts toward your ${degree} ${unit}.`}</li>}
              </ul>
            )}
          </section>
          <section>
            <h3 className="text-base font-bold">Move to</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[...(c.placeholder ? [] : [{ ordinal: -1, label: before }]), ...slots].map((s) => {
                const here = s.ordinal === c.term;
                return <button key={s.ordinal} disabled={here} onClick={() => act(() => onMove(s.ordinal))} className={`min-h-11 rounded-md border-2 px-2 py-1.5 text-sm font-semibold ${here ? "border-ink bg-ink text-on-ink" : "border-ink/40 bg-surface hover:border-ink hover:bg-tint"}`}>{s.label}{here && <span className="sr-only"> (it is here now)</span>}</button>;
              })}
            </div>
          </section>
          <div className="flex flex-wrap gap-2 border-t-2 border-ink/15 pt-4">
            {onSwap && <Button variant="secondary" size="lg" onClick={() => act(onSwap)}><LifeBuoy size={15} aria-hidden />Can&apos;t get in?</Button>}
            <Button variant="danger" size="lg" onClick={() => act(onRemove)}><Trash2 size={15} aria-hidden />Remove</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
