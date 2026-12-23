"use client";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileDown } from "lucide-react";
import Link from "next/link";
import { use, useMemo, useState } from "react";
import PrintSheet from "@/components/PrintSheet";
import { useSchool } from "@/app/providers";
import { Button, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { beforeLabel, cohortOf, toStudent, visibleSlots, type Plan } from "@/lib/plan";

const statusLabel = { completed: "Done", in_progress: "In progress", planned: "" } as const;
const AUDIT_LABEL: Record<string, string> = { satisfied: "Complete", partial: "In progress", unsatisfied: "Not started", unknown: "Not checked" };

/** A read-only view of a shared plan. No sign-in, no editing, nothing saved in this browser. */
export default function SharedPlanPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const shared = useQuery({ queryKey: ["shared", token], queryFn: () => api.sharedPlan(token), retry: false, staleTime: Infinity });
  const d = shared.data;
  const { edition: current, schools } = useSchool();
  const [beforeOpen, setBeforeOpen] = useState(true);
  const ed = d ? (d.edition_id ?? current) : null;     // plans saved without an edition fall back to the school's current one
  const cohort = d ? cohortOf(d.data.entry) : null;
  const calendar = useQuery({ queryKey: ["calendar", ed, cohort], queryFn: () => api.calendar(ed!, cohort!), enabled: ed != null && cohort != null, staleTime: Infinity });
  const programs = useQuery({ queryKey: ["programs", ed], queryFn: () => api.programs(ed!), enabled: ed != null, staleTime: 10 * 60_000 });
  const plan: Plan | null = useMemo(() => (d ? { school: d.school ?? "", entry: d.data.entry, programs: d.data.programs, courses: d.data.courses, showSummers: d.data.showSummers } : null), [d]);
  const student = useMemo(() => (plan ? toStudent(plan) : null), [plan]);
  const slugs = d?.data.programs ?? [];
  const audit = useQuery({ queryKey: ["audit-shared", ed, token], queryFn: () => api.audit(ed!, student!, slugs), enabled: ed != null && student != null && slugs.length > 0, staleTime: Infinity });
  const names = useMemo(() => Object.fromEntries((programs.data ?? []).map((p) => [p.slug, p.name])), [programs.data]);

  if (shared.isLoading) return <div className="mx-auto max-w-5xl py-6"><Skeleton className="mb-4 h-10 w-80" /><Skeleton className="h-64 w-full" /></div>;
  if (shared.error || !d || !plan) {
    const gone = shared.error instanceof ApiError && shared.error.status === 404;
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-bold">{gone ? "This link is not valid any more" : "Could not load this plan"}</h1>
        <p className="mt-2 text-ink-2">{gone ? "It may have expired or been removed by its owner. Ask them for a new one." : "Check your connection and try again."}</p>
        <Link href="/plan" className="mt-4 inline-block font-semibold underline">Make your own plan</Link>
      </div>
    );
  }
  const sch = schools.find((s) => s.slug === d.school);
  const before = beforeLabel(sch ?? { name: d.school_name ?? "college" });
  const slots = calendar.data ? visibleSlots(calendar.data.slots, plan.courses) : [];
  const by = (t: number) => plan.courses.filter((c) => c.term === t);
  const credits = (t: number) => by(t).reduce((s, c) => s + c.credits, 0);
  const total = plan.courses.reduce((s, c) => s + c.credits, 0);
  const shown = slots.filter((s) => !s.optional || by(s.ordinal).length > 0);

  const Term = ({ label, term, collapsible }: { label: string; term: number; collapsible?: boolean }) => (
    <section aria-label={label} className="rounded-xl bg-surface/65 p-3 print:border print:border-ink/20">
      <div className={`${collapsible && !beforeOpen ? "" : "mb-2 "}flex items-center justify-between px-1.5`}>
        <h2 className="font-semibold">{collapsible ? (
          <button onClick={() => setBeforeOpen(!beforeOpen)} aria-expanded={beforeOpen} className="-ml-1 inline-flex items-center gap-1 rounded px-1 hover:bg-tint">{beforeOpen ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}{label}</button>
        ) : label}</h2>
        <span className="text-[13px] text-ink-2">{credits(term)} cr</span>
      </div>
      {(!collapsible || beforeOpen) && <ul className="space-y-1.5">
        {by(term).map((c) => (
          <li key={c.code} className="rounded-xl bg-surface px-3 py-2 text-sm print:border print:border-ink/10">
            <b>{c.placeholder ? "Elective" : c.code}</b> <span className="text-ink-3">· {c.credits} cr{statusLabel[c.status] ? ` · ${statusLabel[c.status]}` : ""}</span>
            <div className="text-ink-2">{c.title}</div>
          </li>
        ))}
        {by(term).length === 0 && <li className="px-1.5 text-sm text-ink-3">No courses</li>}
      </ul>}
    </section>
  );

  return (
    <div className="mx-auto max-w-[1200px] py-2">
      <PrintSheet title={d.name} schoolName={d.school_name ?? ""} entry={plan.entry} courses={plan.courses} slots={slots} audits={audit.data?.audits ?? []} names={names} beforeLabel={before} unit={sch?.calendar?.unit_label ?? "credits"} degree={calendar.data?.degree_credits} sharedOn={new Date(d.shared_at).toLocaleDateString()} />
      <div className="print:hidden">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink-2">Shared plan, read-only{d.school_name ? ` · ${d.school_name}` : ""}</p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{d.name}</h1>
          <p className="mt-1.5 text-ink-2">Starting {plan.entry.season} {plan.entry.year} · {total} credits · shared {new Date(d.shared_at).toLocaleDateString()}</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="secondary" onClick={() => window.print()}><FileDown size={14} aria-hidden />Export</Button>
          <Button variant="primary" href="/plan">Make your own plan</Button>
        </div>
      </div>
      {slugs.length > 0 && (
        <section aria-label="Programs" className="mb-5 rounded-xl bg-surface p-4">
          <h2 className="mb-2 text-lg font-semibold">Programs</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {slugs.map((s) => {
              const a = audit.data?.audits.find((x) => x.slug === s);
              return <li key={s} className="flex items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-2.5 text-sm"><span className="font-semibold">{names[s] ?? s}</span><span className="text-ink-2">{a ? a.percent == null ? "No reliable percentage" : `${AUDIT_LABEL[a.status] ?? a.status} · ${Math.round(a.percent)}%${a.trust === "reviewed" ? "" : " · not yet checked by a person"}` : audit.isLoading ? "Checking…" : ""}</span></li>;
            })}
          </ul>
        </section>
      )}
      <div className="grid items-start gap-3.5 md:grid-cols-2 xl:grid-cols-4 print:grid-cols-4">
        {by(-1).length > 0 && <div className="md:col-span-2 xl:col-span-4"><Term label={before} term={-1} collapsible /></div>}
        {shown.map((s) => <Term key={s.ordinal} label={s.label} term={s.ordinal} />)}
        {!calendar.data && calendar.isLoading && <Skeleton className="h-40 w-full" />}
      </div>
      <p className="mt-6 text-xs text-ink-2">A snapshot shared by its owner. Results come from the catalog and are not an official degree audit.</p>
      </div>
    </div>
  );
}
