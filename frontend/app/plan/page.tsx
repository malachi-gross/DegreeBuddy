"use client";
import { SkippedList } from "@/components/SkippedList";
import { useQuery } from "@tanstack/react-query";
import { Columns3, Waypoints, Ellipsis, ListChecks, GitCompareArrows, ClipboardPaste, Eraser, FileDown, ShieldCheck, SlidersHorizontal, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTitle } from "@/lib/useTitle";
import { useEffect, useMemo, useState } from "react";
import { useSchool } from "../providers";
import BuddyPanel from "@/components/buddy/BuddyPanel";
import { BuddyAvatar } from "@/components/buddy/BuddyMark";
import AutoPlan from "@/components/AutoPlan";
import Detail from "@/components/audit/Detail";
import ProgressBanner from "@/components/audit/ProgressBanner";
import { BackupCheck, SwapDialog } from "@/components/SwapDialog";
import Board, { UnitContext, type Tag } from "@/components/Board";
import PlanMap from "@/components/PlanMap";
import ImportDialog from "@/components/ImportDialog";
import WhatIf from "@/components/WhatIf";
import CourseDialog from "@/components/CourseDialog";
import RightNow from "@/components/RightNow";
import UndoToast from "@/components/UndoToast";
import Onboarding from "@/components/Onboarding";
import WelcomeDialog from "@/components/WelcomeDialog";
import { Button, PlanSkeleton } from "@/components/ui";
import CoursePicker from "@/components/CoursePicker";
import { api } from "@/lib/api";
import PlanBar from "@/components/PlanBar";
import { Menu, Popover } from "@/components/Menu";
import DecisionsPanel, { DecisionsContext, decisionCount } from "@/components/DecisionsPanel";
import { reasonsFor } from "@/lib/audit";
import { applyWait, beforeLabel, cohortOf, entryYears, toStudent, usePlan, visibleSlots, type PlannedCourse } from "@/lib/plan";
import PrintSheet from "@/components/PrintSheet";
import type { Audit, GeneratedPlan, NodeResult, PlanOptions, PoolRequest, StudentIn } from "@/lib/types";
import { Select, Checkbox } from "@/components/controls";

// Solid colors that mark which program a course counts toward: the school's own color first, then three fixed companions.
const PALETTE = ["var(--color-accent)", "#d9822b", "#7a5fd0", "#c2456f"];
const GEN = "var(--color-deep)", FREE = "#9aa3b2";

const VIEW_KEY = "degreebuddy.planView";          // Terms or Map, whichever this browser used last

function useDebounced<T>(v: T, ms = 350): T {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export default function PlanPage() {
  const router = useRouter();
  const { school, edition, editions, editionInfo, catalogOverride, setCatalogOverride, catalogNote, setEntry: reportEntry } = useSchool();
  useTitle("My plan", school?.theme?.short_name ?? school?.name);
  const { plan: saved, addCourse, removeCourse, moveCourse, setStatus, setEntry, setShowSummers, replaceCourses, setOverride, setGradeFloors, clearGradeFloor, reset, cloud, toggleProgram, setStatuses, undoLast } = usePlan(school?.slug, edition);
  useEffect(() => { if (saved?.entry) reportEntry(saved.entry); }, [saved?.entry?.year, saved?.entry?.season, reportEntry]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setView] = useState<"terms" | "map">("terms");
  useEffect(() => { if (localStorage.getItem(VIEW_KEY) === "map") setView("map"); }, []);
  const show = (v: "terms" | "map") => { setView(v); localStorage.setItem(VIEW_KEY, v); };
  const [picker, setPicker] = useState<{ term: number; suggest?: PoolRequest } | null>(null);
  const [detail, setDetail] = useState<{ slug: string; section?: string } | null>(null);
  const [decisionsOpen, setDecisionsOpen] = useState(false);
  const [focusCode, setFocusCode] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [advisor, setAdvisor] = useState(false);
  const [whatIf, setWhatIf] = useState(false);
  const [welcomed, setWelcomed] = useState(false);     // the first-visit dialog was closed (or skipped) this visit
  const [fresh, setFresh] = useState(false);              // this visit began with an empty plan: show the welcome dialog until it is closed
  const [courseOpen, setCourseOpen] = useState<string | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [backupTerm, setBackupTerm] = useState<number | null>(null);
  const [autoOpen, setAutoOpen] = useState(false);
  const [leftOut, setLeftOut_] = useState<{ code: string; reason: string }[]>([]);   // requirements the last accepted auto-plan could not schedule
  const leftKey = `degreebuddy.notScheduled.${school?.slug ?? ""}`;
  useEffect(() => { try { setLeftOut_(JSON.parse(localStorage.getItem(leftKey) ?? "[]")); } catch { setLeftOut_([]); } }, [leftKey]);
  const setLeftOut = (xs: { code: string; reason: string }[]) => { setLeftOut_(xs); try { localStorage.setItem(leftKey, JSON.stringify(xs)); } catch { /* private mode */ } };
  const [preview, setPreview] = useState<{ result: GeneratedPlan; opt: PlanOptions } | null>(null);

  // An auto-plan preview is merged over the saved plan for display only; Accept writes it, Discard drops it.
  const merged = useMemo(() => {
    if (!saved) return null;
    if (!preview) return { plan: saved, suggested: new Set<string>() };
    const move = new Set(preview.opt.move ?? []), first = preview.result.first_term ?? 0;
    // the planner leaves terms that are over alone, whatever the options say
    const base = saved.courses.filter((c) => c.status !== "planned" || c.term < first || (preview.opt.lock_planned && !move.has(c.code)));
    const have = new Set(base.map((c) => c.code));
    const real: PlannedCourse[] = preview.result.items.flatMap((i) => i.code && !have.has(i.code) ? [{
      ...(move.has(i.code) ? saved.courses.find((c) => c.code === i.code) : {}),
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
  const urls = useMemo(() => Object.fromEntries((programs.data ?? []).map((p) => [p.slug, p.url])), [programs.data]);
  const uncertain = useMemo(() => new Set((programs.data ?? []).filter((p) => p.trust === "low").map((p) => p.slug)), [programs.data]);   // rules read too badly to plan from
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

  // the map asks only when the set of courses changes; which term each sits in is compared on the page
  const codes = useMemo(() => [...new Set((plan?.courses ?? []).filter((c) => !c.placeholder).map((c) => c.code))].sort(), [plan?.courses]);
  const links = useQuery({ queryKey: ["links", edition, codes.join()], enabled: view === "map" && edition != null && codes.length > 0, queryFn: () => api.links(edition!, codes), placeholderData: (p) => p, staleTime: Infinity });

  useEffect(() => { if (saved && programs.data && edition != null && !welcomed && !fresh && saved.programs.length === 0 && saved.courses.length === 0) setFresh(true); }, [saved, programs.data, edition, welcomed, fresh]);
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

  // wait for the program list too: it carries the names and the gen-ed tab, so the plan and its labels appear together (never raw slugs)
  if (!plan || !saved || edition == null || !calendar.data || (plan.programs.length > 0 && !programs.data && !programs.error)) {
    return calendar.error ? <p className="px-3 py-10 text-ink-2">This school does not start terms in that season. Pick another entry term.</p> : <PlanSkeleton />;
  }
  const canAutoPlan = auditSlugs.some((s) => !uncertain.has(s));
  const seasons = (school?.calendar?.terms ?? [{ name: "fall", optional: false }, { name: "spring", optional: false }]).map((t) => t.name);
  const degree = calendar.data.degree_credits ?? 120;
  const unit = calendar.data.unit_label ?? "credits";

  // default landing term for "find courses": the first regular term that is not yet a full load
  const load = (t: number) => plan.courses.filter((c) => c.term === t).reduce((x, c) => x + c.credits, 0);
  const nextTerm = slots.find((sl) => !sl.optional && sl.open !== false && load(sl.ordinal) < 12)?.ordinal ?? slots.find((sl) => sl.open !== false)?.ordinal ?? 0;
  const planned = plan.courses.reduce((s, c) => s + c.credits, 0);
  const noCredit = audit.data?.no_credit ?? [];                                       // courses over a limit that no tracked program counts
  const total = planned - noCredit.reduce((s, n) => s + n.credits, 0);               // what actually counts toward the degree
  const overloads = slots.filter((sl) => load(sl.ordinal) > sl.credit_max).map((sl) => `${sl.label}: ${load(sl.ordinal)} ${unit}`);
  const issues = validate.data?.issues ?? [];
  const errors = issues.filter((i) => i.severity === "error").length;
  const unchecked = new Set(issues.filter((i) => i.kind === "requisite_unknown").map((i) => i.code)).size;
  const audits = audit.data?.audits ?? [];
  const pickerSlots = calendar.data.slots.filter((x) => !x.optional || plan.showSummers || plan.courses.some((c) => c.term === x.ordinal) || (picker && x.ordinal === picker.term)).slice(0, Math.max(slots.length, 1));

  return (
    <div className={`mx-auto max-w-[1500px] ${advisor ? "lg:flex lg:items-start lg:gap-5 max-lg:pb-[64vh]" : ""}`}>
      <main className="min-w-0 flex-1">
        <PrintSheet title={school ? `${school.theme?.short_name ?? school.name} degree plan` : "Degree plan"} schoolName={school?.name ?? ""} catalogLabel={editions.length > 1 ? editionInfo?.label : null} entry={plan.entry} courses={plan.courses} slots={slots}
          audits={audits.filter((a) => tracked.includes(a.slug))} names={names} beforeLabel={beforeLabel(school)} unit={unit} degree={degree} />
        <div className="print:hidden">
        <PlanBar cloud={cloud} />
        <div className="mb-4 print:mb-2">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="min-w-0">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Your four-year plan</h1>
              <p className="mt-1 text-ink-2" aria-live="polite">
                {plan.courses.length === 0 ? "Add courses to each term. We check prerequisites and requirements as you go." :
                  errors ? `${errors} course${errors > 1 ? "s need" : " needs"} a second look.` :
                  unchecked ? `No prerequisite problems found, but ${unchecked} course${unchecked > 1 ? "s" : ""} could not be fully checked.` : "No prerequisite problems found."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Button variant="primary" onClick={() => setAutoOpen(true)} disabled={!canAutoPlan || !!preview} title={!canAutoPlan ? "The requirements of the programs you track could not be read reliably enough to plan from" : undefined}><Sparkles size={14} aria-hidden />Auto-plan</Button>
              <Button variant="secondary" onClick={() => setWhatIf(true)} disabled={!plan.courses.length} title="Compare how your courses count toward other majors"><GitCompareArrows size={14} aria-hidden />What if…</Button>
              <Popover label="Plan settings" title="Start term and summers" button={<><SlidersHorizontal size={14} aria-hidden /><span className="max-sm:sr-only">Starts {plan.entry.season[0].toUpperCase() + plan.entry.season.slice(1)} {plan.entry.year}</span></>} panelClass="w-64">
                {() => (
                  <div className="space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-ink-2">First term</p>
                    <div className="flex flex-wrap gap-2">
                      <Select label="Entry term" value={plan.entry.season} onChange={(season) => setEntry({ ...plan.entry, season })} options={seasons.map((n) => ({ value: n, label: n[0].toUpperCase() + n.slice(1) }))} />
                      <Select label="Entry year" value={plan.entry.year} onChange={(year) => setEntry({ ...plan.entry, year })} options={entryYears(plan.entry.year).map((y) => ({ value: y, label: String(y) }))} />
                    </div>
                    <Checkbox checked={plan.showSummers} onChange={setShowSummers}>Show summers</Checkbox>
                    {editions.length > 0 && (
                      <div className="space-y-1.5 border-t border-ink/15 pt-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-ink-2">Catalog year</p>
                        <Select label="Catalog year" value={catalogOverride ?? ""} onChange={(v) => setCatalogOverride(v || null)}
                          options={[{ value: "", label: `Match my start${editionInfo && !catalogOverride ? ` (${editionInfo.label})` : ""}` }, ...editions.map((e) => ({ value: e.label, label: e.label }))]} />
                        <p className="text-xs leading-snug text-ink-2">{catalogNote ?? "Requirements follow the catalog from the year you started. Change it if you follow a different one (transfer, returning, changed majors)."}</p>
                      </div>
                    )}
                  </div>
                )}
              </Popover>
              <Menu label="More actions" button={<><Ellipsis size={16} aria-hidden /><span className="max-sm:sr-only">More</span></>} items={[
                ...(decisionCount(plan.courses) ? [{ label: `Your decisions (${decisionCount(plan.courses)})`, icon: <ShieldCheck size={14} />, onClick: () => setDecisionsOpen(true), title: "Overrides and grade confirmations you've saved" }] : []),
                { label: "Import", icon: <ClipboardPaste size={14} />, onClick: () => setImporting(true), title: "Paste a transcript or course list" },
                { label: "Registration day", icon: <ListChecks size={14} />, onClick: () => router.push("/register"), title: "Your classes in the order to register, with replacements if one is full" },
                { label: "Export", icon: <FileDown size={14} />, onClick: () => window.print(), title: "Opens a clean copy of your plan. Choose Save as PDF as the destination." },
                { label: "Clear plan", icon: <Eraser size={14} />, onClick: () => { reset(); setLeftOut([]); }, danger: true, divider: true },
              ]} />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
            <div className="flex min-w-0 items-center gap-2.5" title={`${total} of ${degree} ${unit} planned and counting toward the degree`}>
              <span className="text-sm font-bold tabular-nums text-ink-2">{total} / {degree} {unit}</span>
              <span role="progressbar" aria-label="Planned toward the degree" aria-valuenow={Math.min(100, Math.round((total / (degree || 1)) * 100))} aria-valuemin={0} aria-valuemax={100} className="h-2 w-28 overflow-hidden rounded-sm border-2 border-ink bg-surface sm:w-40"><span className="block h-full bg-accent" style={{ width: `${Math.min(100, (total / (degree || 1)) * 100)}%` }} /></span>
            </div>
            {overloads.length > 0 && <span className="text-sm font-semibold text-warn-ink" title="Terms above the usual maximum load">Heavy load: {overloads.join(", ")}</span>}
            {editions.length > 1 && editionInfo && <span className="text-sm font-semibold text-ink-2" title={catalogNote ?? "The catalog year your requirements follow"}>{editionInfo.label} catalog</span>}
            {tracked.length === 0 && plan.courses.length > 0 && <Link href="/programs" className="text-sm font-semibold underline underline-offset-2">Track a major or minor to see what is left</Link>}
                      </div>
        </div>
        {noCredit.length > 0 && (
          <p role="note" className="mb-3 rounded-2xl bg-warn-bg px-3.5 py-2 text-sm print:hidden">
            <strong>{noCredit.length === 1 ? "1 course earns no credit:" : `${noCredit.length} courses earn no credit:`}</strong>{" "}
            {noCredit.map((n) => `${n.code} (${n.credits} ${n.credits === 1 ? unit.replace(/s$/, "") : unit}, ${n.why})`).join("; ")}. They are over a limit in your requirements and nothing else you track uses them, so they are left out of your total.
          </p>
        )}
        {catalogNote && (
          <p role="note" className="mb-3 rounded-lg border-2 border-part bg-warn-bg px-3.5 py-2.5 text-sm print:hidden"><strong>This may not be your catalog year.</strong> {catalogNote} Check your own year’s requirements with your advisor.</p>
        )}
        {!preview && plan.courses.length > 0 && <RightNow plan={plan} slots={calendar.data.slots} issues={issues} unit={unit} onStatus={setStatuses} onAdd={(t) => setPicker({ term: t })} onBackup={student && auditSlugs.length > 0 ? setBackupTerm : undefined} />}
        <ProgressBanner audits={audits} names={names} urls={urls} tracked={tracked} loading={audit.isFetching} error={audit.error ? "Could not check requirements right now." : null} unit={unit}
          onOpen={(slug, section) => setDetail({ slug, section })} onFill={(p) => setPicker({ term: nextTerm, suggest: p })} />
        {preview && (
          <div role="region" aria-label="Auto-plan preview" className="mb-4 space-y-2 rounded-xl bg-surface p-4 outline-dashed outline-2 -outline-offset-4 outline-ink/30">
            <p className="font-semibold">Previewing an auto-generated plan <span className="font-normal text-ink-2">· dashed cards are suggestions. Nothing is saved yet.</span></p>
            <p className="text-sm text-ink-2">{preview.result.message}</p>
            {!!preview.result.skipped?.length && (
              <div role="note" className="rounded-2xl bg-warn-bg px-3.5 py-2 text-sm">
                <SkippedList items={preview.result.skipped} intro={<><strong>Not scheduled by Auto-plan.</strong> These stay open in your degree audit.</>} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="lg" onClick={() => { replaceCourses(plan.courses); setLeftOut(preview.result.skipped ?? []); setPreview(null); }}>Accept plan</Button>
              <Button variant="ghost" size="lg" onClick={() => setPreview(null)}>Discard</Button>
              <Button variant="ghost" size="lg" onClick={() => { setPreview(null); setAutoOpen(true); }}>Change options</Button>
            </div>
          </div>
        )}
        {welcomed && tracked.length === 0 && plan.courses.length === 0 && programs.data && <Onboarding programs={programs.data} tracked={tracked} onToggle={toggleProgram} />}
        {leftOut.length > 0 && !preview && (
          <div role="note" className="mb-4 flex items-start gap-3 rounded-2xl bg-warn-bg px-4 py-3 text-sm">
            <div className="flex-1"><SkippedList items={leftOut} intro={<><strong>Not scheduled by Auto-plan.</strong> These are still open in your degree audit.</>} /></div>
            <button onClick={() => setLeftOut([])} aria-label="Dismiss" className="rounded-md p-0.5 hover:bg-surface/70"><X size={16} /></button>
          </div>
        )}
        {codes.length > 0 && (
          <div role="group" aria-label="Show your plan as" className="mb-3 inline-flex overflow-hidden rounded-md border-2 border-ink">
            {([["terms", "Terms", Columns3], ["map", "Map", Waypoints]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => show(v)} className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-bold focus-visible:-outline-offset-2 ${view === v ? "bg-ink text-on-ink" : "bg-surface text-ink hover:bg-tint"}`}><Icon size={15} aria-hidden />{label}</button>
            ))}
          </div>
        )}
        {view === "map" && codes.length > 0 ? <PlanMap plan={plan} slots={slots} needs={links.data?.needs} failed={links.isError} onRetry={() => links.refetch()} issues={issues} onTerms={() => show("terms")} onSwap={preview ? undefined : setSwapFor} /> :
        <DecisionsContext.Provider value={{ focus: focusCode, openAll: () => setDecisionsOpen(true), edit: (c) => { setDecisionsOpen(false); setFocusCode(c); }, clearFocus: () => setFocusCode(null) }}><UnitContext.Provider value={unit}><Board plan={plan} slots={slots} suggested={merged?.suggested} tagFor={tagFor} issues={issues} onMove={moveCourse} onRemove={removeCourse} onAdd={(t) => setPicker({ term: t })} onStatus={setStatus} onAddCourse={addCourse} onOverride={setOverride} onConfirmGrades={setGradeFloors} onSwap={student && auditSlugs.length > 0 ? setSwapFor : undefined} onOpen={setCourseOpen} onBackup={student && auditSlugs.length > 0 ? setBackupTerm : undefined} /></UnitContext.Provider></DecisionsContext.Provider>}
        </div>
      </main>
      {decisionsOpen && <DecisionsPanel courses={plan.courses} onClose={() => setDecisionsOpen(false)} onEdit={(c) => { setDecisionsOpen(false); setFocusCode(c); }}
        onUndo={(c) => setOverride(c, null)} onClearGrade={clearGradeFloor} />}
      {detail && <Detail audits={audits} names={names} urls={urls} kinds={kinds} initial={detail.slug} section={detail.section} onClose={() => setDetail(null)} onFill={(p) => { setDetail(null); setPicker({ term: nextTerm, suggest: p }); }} />}
      {autoOpen && canAutoPlan && <AutoPlan unit={unit} lightCap={calendar.data.light_cap ?? 15} maxChoices={calendar.data.max_credit_choices ?? [12, 13, 14, 15, 16, 17]} seasons={seasons} edition={edition} plan={saved} programs={auditSlugs.filter((s) => !uncertain.has(s))} leftOut={auditSlugs.filter((s) => uncertain.has(s))} names={names} onClose={() => setAutoOpen(false)} onPreview={(result, opt) => { setPreview({ result, opt }); setAutoOpen(false); }} />}
      {fresh && !welcomed && programs.data && !preview && (
        <WelcomeDialog school={school} programs={programs.data} tracked={tracked} onToggle={toggleProgram} entry={plan.entry} seasons={seasons} onEntry={setEntry} canAutoPlan={canAutoPlan} onAutoPlan={() => setAutoOpen(true)} onImport={() => setImporting(true)} onCredit={() => setPicker({ term: -1 })} busy={importing || picker !== null} courseCount={plan.courses.length} onClose={() => setWelcomed(true)} />
      )}
      {courseOpen && (() => { const c = plan.courses.find((x) => x.code === courseOpen); return c && (
        <CourseDialog c={c} edition={edition} reasons={reasonsFor(audits, c.code, names, urls)} loading={audit.isFetching} codes={codes} slots={pickerSlots} before={beforeLabel(school)} unit={unit} degree={degree} noCredit={noCredit.find((n) => n.code === c.code)?.why}
          onMove={(t) => moveCourse(c.code, t)} onRemove={() => removeCourse(c.code)} onSwap={student && auditSlugs.length > 0 && c.status === "planned" && c.term >= 0 && !c.placeholder ? () => setSwapFor(c.code) : undefined} onClose={() => setCourseOpen(null)} />
      ); })()}
      {undoLast && !preview && <UndoToast label={undoLast.label} onUndo={undoLast.run} onClose={undoLast.dismiss} />}
      {swapFor && student && <SwapDialog edition={edition} student={student} programs={auditSlugs} code={swapFor} onClose={() => setSwapFor(null)}
        onReplace={(from, o) => { removeCourse(from); addCourse({ code: o.code, title: o.title, credits: o.credits, term: o.term, status: "planned", source: "resident" }); }}
        onWait={preview ? undefined : (w) => replaceCourses(applyWait(saved.courses, w, calendar.data.slots, calendar.data.default_course_credits))} />}
      {backupTerm !== null && student && <BackupCheck edition={edition} student={student} programs={auditSlugs} term={backupTerm} termLabel={slots.find((x) => x.ordinal === backupTerm)?.label ?? ""} onClose={() => setBackupTerm(null)}
        onSwap={(c) => { setBackupTerm(null); setSwapFor(c); }} />}
      {whatIf && student && <WhatIf edition={edition} student={student} programs={programs.data ?? []} tracked={tracked} trackedAudits={audit.data?.audits ?? []} names={names} onTrack={toggleProgram} onClose={() => setWhatIf(false)} />}
      {!advisor && (
        <button onClick={() => setAdvisor(true)} title="Ask Buddy about your plan"
          className="print:hidden fixed bottom-[4.75rem] right-4 z-20 inline-flex items-center gap-2.5 rounded-full border-2 border-ink bg-surface py-1.5 pl-1.5 pr-4 text-sm font-bold shadow-pop hover:bg-tint md:bottom-6 md:right-6">
          <BuddyAvatar size={30} />Ask Buddy
        </button>
      )}
      {advisor && <BuddyPanel plan={plan} edition={edition} school={school?.theme?.short_name ?? school?.name ?? "your school"} slots={pickerSlots} names={names}
        storageKey={`degreebuddy.buddy.${school?.slug ?? "x"}.${cloud.activeId ?? "local"}`} onClose={() => setAdvisor(false)}
        replaceCourses={replaceCourses} toggleProgram={toggleProgram} addCourse={addCourse} />}
      {importing && edition != null && <ImportDialog edition={edition} slots={pickerSlots} have={new Set(plan.courses.map((c) => c.code))} entry={plan.entry} startSeasons={seasons} canMoveStart={!plan.courses.some((c) => c.term >= 0)} onMoveStart={setEntry} onImport={(cs) => cs.forEach(addCourse)} onClose={() => setImporting(false)} />}
      {picker !== null && <CoursePicker key={JSON.stringify(picker)} edition={edition} term={picker.term} suggest={picker.suggest} slots={pickerSlots} have={new Set(plan.courses.map((c) => c.code))} onPick={addCourse} onClose={() => setPicker(null)} />}
    </div>
  );
}
