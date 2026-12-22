"use client";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSchool } from "@/app/providers";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { beforeLabel, cohortOf, usePlan, visibleSlots } from "@/lib/plan";
import { Select } from "@/components/controls";

/** Pick a term and drop a catalog course into the saved plan. Shows where it already is if it is in the plan. */
export default function AddToPlan({ code, title, credits }: { code: string; title: string; credits: number }) {
  const { school, edition } = useSchool();
  const { plan, addCourse, removeCourse } = usePlan(school?.slug, edition);
  const cal = useQuery({ queryKey: ["calendar", edition, plan ? cohortOf(plan.entry) : null], queryFn: () => api.calendar(edition!, cohortOf(plan!.entry)), enabled: edition != null && !!plan, staleTime: Infinity });
  const [term, setTerm] = useState<number | null>(null);
  const slots = plan && cal.data ? visibleSlots(cal.data.slots, plan.courses).filter((s) => !s.optional || plan.showSummers || plan.courses.some((c) => c.term === s.ordinal)) : [];
  const load = (t: number) => plan?.courses.filter((c) => c.term === t).reduce((x, c) => x + c.credits, 0) ?? 0;
  const dflt = slots.find((s) => !s.optional && load(s.ordinal) < 12)?.ordinal ?? slots[0]?.ordinal ?? 0;
  useEffect(() => { if (term === null && slots.length) setTerm(dflt); }, [term, slots.length, dflt]);
  if (!plan) return null;
  const existing = plan.courses.find((c) => c.code === code);
  const labelOf = (t: number) => (t < 0 ? beforeLabel(school) : cal.data?.slots.find((s) => s.ordinal === t)?.label ?? "your plan");
  if (existing) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-surface/80 px-3 py-1.5"><Check size={15} aria-hidden />In your plan · {labelOf(existing.term)}</span>
        <Link href="/plan" className="underline">View plan</Link>
        <button onClick={() => removeCourse(code)} className="underline">Remove</button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select label="Term to add to" prefix="Term" value={term ?? dflt} onChange={setTerm} options={[{ value: -1, label: beforeLabel(school) }, ...slots.map((s) => ({ value: s.ordinal, label: s.label }))]} />
      <Button variant="primary" disabled={!cal.data}
        onClick={() => { const t = term ?? dflt; addCourse({ code, title, credits, term: t, status: t < 0 ? "completed" : "planned", source: t < 0 ? "by_exam" : "resident" }); }}>
        <Plus size={15} aria-hidden />Add to plan
      </Button>
    </div>
  );
}

/** Everything a compact add button needs, computed once per page so a list of cards shares one plan and one calendar. */
export function useQuickAdd(planApi: Pick<ReturnType<typeof usePlan>, "plan" | "addCourse" | "removeCourse">) {
  const { edition, school } = useSchool();
  const { plan, addCourse, removeCourse } = planApi;
  const cal = useQuery({ queryKey: ["calendar", edition, plan ? cohortOf(plan.entry) : null], queryFn: () => api.calendar(edition!, cohortOf(plan!.entry)), enabled: edition != null && !!plan, staleTime: Infinity });
  const slots = plan && cal.data ? visibleSlots(cal.data.slots, plan.courses).filter((s) => !s.optional || plan.showSummers || plan.courses.some((c) => c.term === s.ordinal)) : [];
  const load = (t: number) => plan?.courses.filter((c) => c.term === t).reduce((x, c) => x + c.credits, 0) ?? 0;
  const dflt = slots.find((s) => !s.optional && load(s.ordinal) < 12)?.ordinal ?? slots[0]?.ordinal ?? 0;
  const labelOf = (t: number) => (t < 0 ? beforeLabel(school) : slots.find((s) => s.ordinal === t)?.label ?? "your plan");
  return { plan, slots, dflt, ready: !!plan && !!cal.data, addCourse, removeCourse, labelOf };
}
export type QuickAddCtx = ReturnType<typeof useQuickAdd>;

/** A small "+ Add" button that opens a term menu right where it sits, or shows where the course already is. `suggest` preselects a term. */
export function QuickAdd({ ctx, code, title, credits, suggest }: { ctx: QuickAddCtx; code: string; title: string; credits: number; suggest?: number }) {
  const [open, setOpen] = useState(false);
  const { plan, slots, ready, addCourse, removeCourse, labelOf, dflt } = ctx;
  if (!plan) return null;
  const existing = plan.courses.find((c) => c.code === code);
  if (existing) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-gen px-2.5 py-1 text-xs font-bold">
        <Check size={13} aria-hidden />In plan · {labelOf(existing.term)}
        <button onClick={() => removeCourse(code)} aria-label={`Remove ${code} from your plan`} className="rounded p-0.5 hover:bg-ink/10"><X size={12} /></button>
      </span>
    );
  }
  const add = (t: number) => { addCourse({ code, title, credits, term: t, status: t < 0 ? "completed" : "planned", source: t < 0 ? "by_exam" : "resident" }); setOpen(false); };
  return (
    <span className="relative inline-block" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button disabled={!ready} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}
        className="inline-flex min-h-8 items-center gap-1 rounded-md border-2 border-ink bg-surface px-3 py-1 text-xs font-bold hover:bg-tint disabled:opacity-40 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-4"><Plus size={13} aria-hidden />Add</button>
      {open && (
        <>
          <button aria-label="Close menu" tabIndex={-1} className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
          <ul role="menu" aria-label={`Add ${code} to`} className="absolute bottom-full right-0 z-30 mb-1 max-h-60 w-48 overflow-auto rounded-lg border-2 border-ink bg-surface py-1 shadow-pop">
            {slots.map((s) => (
              <li key={s.ordinal} role="none"><button role="menuitem" autoFocus={s.ordinal === (suggest ?? dflt)} onClick={() => add(s.ordinal)} className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-tint ${s.ordinal === (suggest ?? dflt) ? "font-bold" : ""}`}>{s.label}</button></li>
            ))}
            <li role="none" className="border-t border-ink/15"><button role="menuitem" onClick={() => add(-1)} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-tint">{labelOf(-1)}</button></li>
          </ul>
        </>
      )}
    </span>
  );
}
