"use client";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSchool } from "@/app/providers";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { cohortOf, usePlan, visibleSlots } from "@/lib/plan";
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
  const labelOf = (t: number) => (t < 0 ? "before college" : cal.data?.slots.find((s) => s.ordinal === t)?.label ?? "your plan");
  if (existing) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-white/80 px-3 py-1.5"><Check size={15} aria-hidden />In your plan · {labelOf(existing.term)}</span>
        <Link href="/plan" className="underline">View plan</Link>
        <button onClick={() => removeCourse(code)} className="underline">Remove</button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select label="Term to add to" prefix="Term" value={term ?? dflt} onChange={setTerm} options={[{ value: -1, label: "Before college" }, ...slots.map((s) => ({ value: s.ordinal, label: s.label }))]} />
      <Button variant="primary" disabled={!cal.data}
        onClick={() => { const t = term ?? dflt; addCourse({ code, title, credits, term: t, status: t < 0 ? "completed" : "planned", source: t < 0 ? "by_exam" : "resident" }); }}>
        <Plus size={15} aria-hidden />Add to plan
      </Button>
    </div>
  );
}
