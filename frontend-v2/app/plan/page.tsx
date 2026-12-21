"use client";
import { useQuery } from "@tanstack/react-query";
import { Bot, CalendarPlus, GitCompareArrows, ClipboardPaste, Eraser, Printer, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSchool } from "../providers";
import AdvisorPanel from "@/components/AdvisorPanel";
import AutoPlan from "@/components/AutoPlan";
import Detail from "@/components/audit/Detail";
import Summary from "@/components/audit/Summary";
import Board, { UnitContext, type Tag } from "@/components/Board";
import ImportDialog from "@/components/ImportDialog";
import WhatIf from "@/components/WhatIf";
import Onboarding from "@/components/Onboarding";
import { Button, PlanSkeleton } from "@/components/ui";
import CoursePicker from "@/components/CoursePicker";
import { api } from "@/lib/api";
import { downloadIcs, planToIcs } from "@/lib/ics";
import { nextSteps, tallyAudit } from "@/lib/audit";
import PlanBar from "@/components/PlanBar";
import { cohortOf, toStudent, usePlan, visibleSlots, type PlannedCourse } from "@/lib/plan";
import type { Audit, GeneratedPlan, NodeResult, PlanOptions, PoolRequest, StudentIn } from "@/lib/types";
import { Select, Checkbox } from "@/components/controls";

// Solid colors that mark which program a course counts toward: the school's own color first, then three fixed companions.
const PALETTE = ["var(--color-accent)", "#d9822b", "#7a5fd0", "#c2456f"];
const GEN = "var(--color-deep)", FREE = "#9aa3b2";

function useDebounced<T>(v: T, ms = 350): T {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export default function PlanPage() {
  const { school, edition } = useSchool();
  const { plan: saved, addCourse, removeCourse, moveCourse, setStatus, setEntry, setShowSummers, replaceCourses, setOverride, reset, cloud, toggleProgram } = usePlan(school?.slug, edition);
  const [picker, setPicker] = useState<{ term: number; suggest?: PoolRequest } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [advisor, setAdvisor] = useState(false);
  const [whatIf, setWhatIf] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [leftOut, setLeftOut] = useState<{ code: string; reason: string }[]>([]);   // requirements the last accepted auto-plan could not schedule
  const [preview, setPreview] = useState<{ result: GeneratedPlan; opt: PlanOptions } | null>(null);

  // An auto-plan preview is merged over the saved plan for display only; Accept writes it, Discard drops it.
  const merged = useMemo(() => {
    if (!saved) return null;
    if (!preview) return { plan: saved, suggested: new Set<string>() };
    const base = preview.opt.lock_planned ? saved.courses : saved.courses.filter((c) => c.status !== "planned" || c.term < 0);
    const have = new Set(base.map((c) => c.code));
    const real: PlannedCourse[] = preview.result.items.flatMap((i) => i.code && !have.has(i.code) ? [{
      code: i.code, title: i.title, credits: i.credits, term: i.term, status: "planned" as const, source: "resident" as const,
    }] : []);
    // free-elective placeholders collapse to one card per term so the board stays readable
    const byTerm = new Map<number, { n: number; credits: number }>();
    preview.result.items.filter((i) => i.kind === "free_elective").forEach((i) => {
      const x = byTerm.get(i.term) ?? { n: 0, credits: 0 };
      byTerm.set(i.term, { n: x.n + 1, credits: x.credits + i.credits });
    });
    const electives: PlannedCourse[] = Array.from(byTerm, ([term, x]) => ({
      code: `FREE-ELECTIVE-T${term}`, title: `Free electives (${x.n} × ${x.credits / x.n} cr)`, credits: x.credits, term, status: "planned" as const, source: "resident" as const, placeholder: true,
    }));
    const added = [...real, ...electives];
    return { plan: { ...saved, courses: [...base, ...added] }, suggested: new Set(added.map((c) => c.code)) };
  }, [saved, preview]);
  const plan = merged?.plan ?? null;

  const programs = useQuery({ queryKey: ["programs", edition], queryFn: () => api.programs(edition!), enabled: edition != null, staleTime: 10 * 60_000 });
  const cohort = plan ? cohortOf(plan.entry) : null;
  const calendar = useQuery({ queryKey: ["calendar", edition, cohort], queryFn: () => api.calendar(edition!, cohort!), enabled: edition != null && cohort != null, staleTime: Infinity, placeholderData: (p) => p });
  const slots = useMemo(() => (plan && calendar.data ? visibleSlots(calendar.data.slots, plan.courses) : []), [plan, calendar.data]);
  const kinds = useMemo(() => Object.fromEntries((programs.data ?? []).map((p) => [p.slug, p.kind])), [programs.data]);
  const names = useMemo(() => Object.fromEntries((programs.data ?? []).map((p) => [p.slug, p.name])), [programs.data]);
  const genEd = useMemo(() => (programs.data ?? []).filter((p) => p.kind === "gen_ed" && p.has_rules).map((p) => p.slug), [programs.data]);
  const tracked = useMemo(() => plan?.programs ?? [], [plan?.programs]);
  const auditSlugs = useMemo(() => [...tracked, ...genEd.filter((g) => !tracked.includes(g))], [tracked, genEd]);

  // The record is sent to the API as typed; nothing is stored server-side.
  const student = useMemo(() => (plan ? toStudent(plan) : null), [plan]);
  const key = useDebounced(JSON.stringify({ student, auditSlugs }));
  // everything the queries use comes from the debounced snapshot, so enabled-ness and payload always agree
  const snap = useMemo(() => JSON.parse(key) as { student: StudentIn | null; auditSlugs: string[] }, [key]);
  const validate = useQuery({
    queryKey: ["validate", edition, key], enabled: edition != null && (snap.student?.enrollments?.length ?? 0) > 0,
    queryFn: () => api.validate(edition!, snap.student!), placeholderData: (p) => p,
  });
  const audit = useQuery({
    queryKey: ["audit", edition, key], enabled: edition != null && snap.student != null && snap.auditSlugs.length > 0,
    queryFn: () => api.audit(edition!, snap.student!, snap.auditSlugs), placeholderData: (p) => p,
  });

  const order = auditSlugs;
  const tagFor = useMemo(() => {
    const owner = new Map<string, number>();
    (audit.data?.audits ?? []).forEach((a: Audit) => {
      const idx = order.indexOf(a.slug);
      a.sections.forEach((s: NodeResult) => s.codes.forEach((c) => { if (!owner.has(c)) owner.set(c, idx); }));
    });
    return (code: string): Tag => {
      const i = owner.get(code);
      if (i === undefined) return { label: "Elective", color: FREE };
      const slug = order[i];
      return genEd.includes(slug) ? { label: "Gen Ed", color: GEN } : { label: (names[slug] ?? slug).split(",")[0].replace(/ (Major|Minor)$/, "").slice(0, 24), color: PALETTE[tracked.indexOf(slug) % PALETTE.length] };
    };
  }, [audit.data, order, genEd, names, tracked]);

  if (!plan || !saved || edition == null || !calendar.data) {
    return calendar.error ? <p className="px-3 py-10 text-ink-2">This school does not start terms in that season. Pick another entry term.</p> : <PlanSkeleton />;
  }
  const seasons = (school?.calendar?.terms ?? [{ name: "fall", optional: false }, { name: "spring", optional: false }]).map((t) => t.name);
  const degree = calendar.data.degree_credits ?? 120;
  const unit = calendar.data.unit_label ?? "credits";

  // default landing term for "find courses": the first regular term that is not yet a full load
  const load = (t: number) => plan.courses.filter((c) => c.term === t).reduce((x, c) => x + c.credits, 0);
  const nextTerm = slots.find((sl) => !sl.optional && load(sl.ordinal) < 12)?.ordinal ?? 0;
  const total = plan.courses.reduce((s, c) => s + c.credits, 0);
  const issues = validate.data?.issues ?? [];
  const errors = issues.filter((i) => i.severity === "error").length;
  const unchecked = new Set(issues.filter((i) => i.kind === "requisite_unknown").map((i) => i.code)).size;
  const audits = audit.data?.audits ?? [];
  const pickerSlots = calendar.data.slots.filter((x) => !x.optional || plan.showSummers || plan.courses.some((c) => c.term === x.ordinal) || (picker && x.ordinal === picker.term)).slice(0, Math.max(slots.length, 1));

  return (
    <div className="mx-auto grid max-w-[1500px] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <main className="min-w-0">
        <PlanBar cloud={cloud} />
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Your four-year plan</h1>
            <p className="mt-1.5 text-ink-2" aria-live="polite">
              {plan.courses.length === 0 ? "Add courses to each term. We check prerequisites and requirements as you go." :
                errors ? `${errors} course${errors > 1 ? "s need" : " needs"} a second look.` :
                unchecked ? `No prerequisite problems found, but ${unchecked} course${unchecked > 1 ? "s" : ""} could not be fully checked.` : "No prerequisite problems found."}
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
            <Select label="Entry term" prefix="Start" value={plan.entry.season} onChange={(season) => setEntry({ ...plan.entry, season })} options={seasons.map((n) => ({ value: n, label: n[0].toUpperCase() + n.slice(1) }))} />
            <Select label="Entry year" value={plan.entry.year} onChange={(year) => setEntry({ ...plan.entry, year })} options={Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - 3 + i).map((y) => ({ value: y, label: String(y) }))} />
            <Checkbox checked={plan.showSummers} onChange={setShowSummers}>Show summers</Checkbox>
            <span className="px-2 text-sm font-bold tabular-nums text-ink-2">{total} / {degree} {unit}</span>
            {audits.length > 0 && <Button variant="soft" size="md" onClick={() => setDetail(audits[0].slug)} className="lg:hidden">View audit</Button>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => setAutoOpen(true)} disabled={tracked.length === 0 || !!preview} title={tracked.length === 0 ? "Track a major or minor first" : undefined}><Sparkles size={14} aria-hidden />Auto-plan</Button>
            <Button variant="secondary" disabled={!plan.courses.length} onClick={() => setWhatIf(true)} title="Compare how your courses count toward other majors"><GitCompareArrows size={14} aria-hidden /><span className="max-sm:sr-only">What if</span></Button>
            <Button variant="soft" onClick={() => setAdvisor(true)} title="Ask questions about your plan"><Bot size={14} aria-hidden /><span className="max-sm:sr-only">Ask buddy</span></Button>
            <Button variant="secondary" onClick={() => setImporting(true)} title="Paste a transcript or course list"><ClipboardPaste size={14} aria-hidden /><span className="max-sm:sr-only">Import</span></Button>
            <Button variant="secondary" disabled={!plan.courses.length} onClick={() => downloadIcs(`${school?.slug ?? "degree"}-plan`, planToIcs(slots, plan.courses))} title="Download the plan as a calendar file (.ics) for Google, Apple or Outlook Calendar"><CalendarPlus size={14} aria-hidden /><span className="max-sm:sr-only">Calendar</span></Button>
            <Button variant="secondary" onClick={() => window.print()} title="Opens the print dialog; choose Save as PDF"><Printer size={14} aria-hidden /><span className="max-sm:sr-only">Print</span></Button>
            <Button variant="ghost" onClick={() => { if (confirm("Clear your whole plan?")) reset(); }}><Eraser size={14} aria-hidden className="sm:hidden" /><span className="max-sm:sr-only">Clear</span></Button>
            </div>
          </div>
        </div>
        {preview && (
          <div role="region" aria-label="Auto-plan preview" className="mb-4 space-y-2 rounded-xl bg-surface p-4 outline-dashed outline-2 -outline-offset-4 outline-ink/30">
            <p className="font-semibold">Previewing an auto-generated plan <span className="font-normal text-ink-2">· dashed cards are suggestions. Nothing is saved yet.</span></p>
            <p className="text-sm text-ink-2">{preview.result.message}</p>
            {!!preview.result.skipped?.length && (
              <p role="note" className="rounded-2xl bg-warn-bg px-3.5 py-2 text-sm">
                <strong>Not scheduled:</strong> {preview.result.skipped.map((s) => `${s.code} (${s.reason})`).join("; ")}. These stay as open items in your degree audit. Check them with your advisor.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="lg" onClick={() => { replaceCourses(plan.courses); setLeftOut(preview.result.skipped ?? []); setPreview(null); }}>Accept plan</Button>
              <Button variant="ghost" size="lg" onClick={() => setPreview(null)}>Discard</Button>
              <Button variant="ghost" size="lg" onClick={() => { setPreview(null); setAutoOpen(true); }}>Change options</Button>
            </div>
          </div>
        )}
        {tracked.length === 0 && plan.courses.length === 0 && programs.data && <Onboarding programs={programs.data} tracked={tracked} onToggle={toggleProgram} />}
        {leftOut.length > 0 && !preview && (
          <div role="note" className="mb-4 flex items-start gap-3 rounded-2xl bg-warn-bg px-4 py-3 text-sm">
            <p className="flex-1"><strong>Not scheduled by Auto-plan:</strong> {leftOut.map((s) => `${s.code} (${s.reason})`).join("; ")}. They remain open in your degree audit. Check them with your advisor.</p>
            <button onClick={() => setLeftOut([])} aria-label="Dismiss" className="rounded-md p-0.5 hover:bg-surface/70"><X size={16} /></button>
          </div>
        )}
        <UnitContext.Provider value={unit}><Board plan={plan} slots={slots} suggested={merged?.suggested} tagFor={tagFor} issues={issues} onMove={moveCourse} onRemove={removeCourse} onAdd={(t) => setPicker({ term: t })} onStatus={setStatus} onAddCourse={addCourse} onOverride={setOverride} /></UnitContext.Provider>
      </main>
      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
        <Summary audits={audits} names={names} tracked={tracked} loading={audit.isFetching} error={audit.error ? "Could not check requirements right now." : null}
          onOpen={setDetail} onFill={(p) => setPicker({ term: nextTerm, suggest: p })} />
      </aside>
      {detail && <Detail audits={audits} names={names} kinds={kinds} initial={detail} onClose={() => setDetail(null)} onFill={(p) => { setDetail(null); setPicker({ term: nextTerm, suggest: p }); }} />}
      {autoOpen && <AutoPlan unit={unit} lightCap={calendar.data.light_cap ?? 15} maxChoices={calendar.data.max_credit_choices ?? [12, 13, 14, 15, 16, 17]} seasons={seasons} edition={edition} plan={saved} programs={auditSlugs} names={names} onClose={() => setAutoOpen(false)} onPreview={(result, opt) => { setPreview({ result, opt }); setAutoOpen(false); }} />}
      {whatIf && student && <WhatIf edition={edition} student={student} programs={programs.data ?? []} tracked={tracked} trackedAudits={audit.data?.audits ?? []} names={names} onTrack={toggleProgram} onClose={() => setWhatIf(false)} />}
      {advisor && <AdvisorPanel school={school?.name ?? "their school"} onClose={() => setAdvisor(false)} context={[
        `School: ${school?.name}. Entry term: ${plan.entry.season} ${plan.entry.year}. Credits planned: ${total} of ${degree}.`,
        `Tracked programs: ${tracked.map((s) => names[s] ?? s).join("; ") || "none"}.`,
        ...slots.map((sl) => { const cs = plan.courses.filter((c) => c.term === sl.ordinal); return cs.length ? `${sl.label}: ${cs.map((c) => `${c.code} ${c.title} (${c.credits} cr, ${c.status})`).join("; ")}` : null; }).filter(Boolean) as string[],
        plan.courses.some((c) => c.term < 0) ? `Credit before college: ${plan.courses.filter((c) => c.term < 0).map((c) => c.code).join(", ")}` : "",
        ...(audit.data?.audits ?? []).map((a: Audit) => { const t = tallyAudit(a); return `Audit ${names[a.slug] ?? a.slug}: ${a.status}; done ${t.done}, in progress ${t.inprog}, planned ${t.planned}, to do ${t.missing}. Next steps: ${nextSteps(a, 6).map((x) => x.text).join("; ") || "none"}`; }),
      ].filter(Boolean).join("\n").slice(0, 8800)} />}
      {importing && edition != null && <ImportDialog edition={edition} slots={pickerSlots} have={new Set(plan.courses.map((c) => c.code))} entry={plan.entry} startSeasons={seasons} canMoveStart={!plan.courses.some((c) => c.term >= 0)} onMoveStart={setEntry} onImport={(cs) => cs.forEach(addCourse)} onClose={() => setImporting(false)} />}
      {picker !== null && <CoursePicker key={JSON.stringify(picker)} edition={edition} term={picker.term} suggest={picker.suggest} slots={pickerSlots} have={new Set(plan.courses.map((c) => c.code))} onPick={addCourse} onClose={() => setPicker(null)} />}
    </div>
  );
}
