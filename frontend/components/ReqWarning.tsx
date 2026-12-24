"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Info, Plus, ShieldCheck } from "lucide-react";
import { useSchool } from "@/app/providers";
import Requisites, { fromResult, type ReqState } from "@/components/Requisites";
import { api } from "@/lib/api";
import { beforeLabel, type PlannedCourse } from "@/lib/plan";
import OverridePanel, { type Candidate } from "@/components/OverridePanel";
import { overrideParts, useDecisions } from "@/components/DecisionsPanel";
import type { CourseOverride, Issue, Slot } from "@/lib/types";

interface Opt { kind: string; code?: string; why?: ReqState; timing?: "before" | "concurrent_ok" | "concurrent_only"; at_term?: number; min_grade?: string | null; grade?: string | null; text?: string }
interface Missing { need: "all" | "one" | "n"; n?: number; options: Opt[] }
interface Detail { grades?: { code: string; min_grade: string }[]; missing?: Missing[]; unchecked?: { text: string }[]; requisites?: Parameters<typeof fromResult>[0]; override?: CourseOverride; how?: "covered" | "dismissed" }

const list = (all: string[], xs = [...new Set(all)]) => xs.length > 1 ? `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}` : xs[0] ?? "";

interface Props {
  issue: Issue; term: number; slots: Slot[];
  onMove: (code: string, term: number) => void;
  onAddCourse: (c: PlannedCourse) => void;
  onOverride?: (code: string, o: CourseOverride | null) => void;
  onConfirmGrades?: (items: { code: string; grade: string }[]) => void;   // "I got at least this grade" in a course already taken, remembered on that course
  candidates?: Candidate[];                       // other courses in the plan that could stand in for a missing one
}

/** A plan warning that says what to do: a sentence naming the courses and terms, buttons that fix it, and a "Why?" that opens the full requisite block. */
export default function ReqWarning({ issue, term, slots, onMove, onAddCourse, onOverride, onConfirmGrades, candidates = [] }: Props) {
  const { edition, school } = useSchool();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const decisions = useDecisions();
  const ref = useRef<HTMLDivElement>(null);
  const focused = !!decisions && decisions.focus === issue.code;
  useEffect(() => {
    if (!focused) return;
    setOpen(true); setEditing(true); ref.current?.scrollIntoView({ block: "center", behavior: "smooth" }); decisions?.clearFocus();
  }, [focused, decisions]);
  const d = (issue.detail ?? {}) as Detail;
  const label = (t: number) => t < 0 ? (school?.theme?.short_name ?? "college") : slots.find((s) => s.ordinal === t)?.label ?? "another term";
  const here = label(term);
  const earlier = slots.filter((s) => s.ordinal < term && s.ordinal >= 0 && !s.optional && s.open !== false).at(-1);
  const isError = issue.severity === "error";
  const lines: string[] = [];
  const actions: { key: string; text: string; run: () => void }[] = [];

  const addTo = (code: string, slot?: Slot) => {
    if (!slot || edition == null) return;
    actions.push({ key: `add:${code}`, text: `Add ${code} to ${slot.label}`, run: async () => {
      const c = await api.course(edition, code);
      onAddCourse({ code: c.code, title: c.title, credits: c.credits[0], term: slot.ordinal, status: "planned", source: "resident" });
    } });
  };
  const addEarlier = (code: string) => addTo(code, earlier);
  // the fix that keeps the other course where it is: this one goes to the first regular term after it
  const moveLater = (after: number) => {
    const to = slots.find((s) => s.ordinal > after && !s.optional && s.open !== false);
    if (to && issue.code && to.ordinal !== term) actions.push({ key: "later", text: `Move ${issue.code} to ${to.label}`, run: () => onMove(issue.code!, to.ordinal) });
  };
  let together = false;                           // something missing may be taken in the same term, so an earlier term is not needed for it
  for (const m of d.missing ?? []) {
    const usable = m.options.filter((o) => o.kind === "course" && o.code && o.why !== "not_in_catalog");
    const listed = usable.length ? usable : m.options.filter((o) => o.kind === "course" && o.code);
    const opts = listed.filter((o, i) => listed.findIndex((x) => x.code === o.code) === i);      // the same course under two sets of terms is one choice
    if (m.need !== "n" && opts.length === 1) {
      const o = opts[0], code = o.code!;
      if (o.timing && o.timing !== "before" && (o.why === "later" || o.why === "not_in_plan" || !o.why)) {
        together = true;
        lines.push(o.why === "later" ? `${code} is planned for ${label(o.at_term ?? term)}. Take it ${o.timing === "concurrent_only" ? "in" : "by"} ${here}, together with ${issue.code}${o.timing === "concurrent_only" ? "" : " or before it"}.`
          : `Take ${code} ${o.timing === "concurrent_only" ? "together with" : "before or together with"} ${issue.code}. It's not in your plan yet.`);
        if (o.why === "later") actions.push({ key: `mv:${code}`, text: `Move ${code} to ${here}`, run: () => onMove(code, term) });
        else addTo(code, slots.find((s) => s.ordinal === term));
        continue;
      }
      if (o.why === "same_term") lines.push(`${code} is in ${here} too. It needs to come earlier.`);
      else if (o.why === "later") lines.push(`${code} is planned for ${label(o.at_term ?? term)}. It needs to come before ${here}.`);
      else if (o.why === "grade_low") lines.push(`${code} needs a grade of ${o.min_grade} or better${o.grade ? ` (you have ${o.grade})` : ""}.`);
      else if (o.why === "not_in_catalog") lines.push(`${code} is in this course's rules but not in the current catalog, so it can't be added.`);
      else lines.push(`Take ${code} before ${here}. It's not in your plan yet.`);
      if (o.why === "same_term" || o.why === "later") { if (earlier) actions.push({ key: `mv:${code}`, text: `Move ${code} to ${earlier.label}`, run: () => onMove(code, earlier.ordinal) }); moveLater(o.at_term ?? term); }
      else if (o.why === "not_in_plan" || !o.why) addEarlier(code);
    } else if (opts.length) {
      const names = [...new Set(opts.map((o) => o.code!))];
      lines.push(names.length === 1 ? `Take ${names[0]} before ${here}.` : `Take ${m.need === "n" ? `${m.n ?? 2} more of` : "one of"} ${list(names)} before ${here}.`);
      [...new Set(opts.filter((o) => o.why === "not_in_plan").map((o) => o.code!))].slice(0, 3).forEach(addEarlier);
      const placed = opts.filter((o) => (o.why === "same_term" || o.why === "later") && o.at_term !== undefined).map((o) => o.at_term!);
      if (m.need === "one" && placed.length) moveLater(Math.min(...placed));
    } else if (m.options[0]?.text) lines.push(`${m.options[0].text} is needed.`);
  }
  if (!earlier && lines.length && !together) lines.push(`${slots.some((s) => s.ordinal < term && s.ordinal >= 0 && !s.optional) ? `The terms before ${here} are over.` : "This is your first term."} If you've already taken it, add it under ${beforeLabel(school)}.`);
  const cant = (d.unchecked ?? []).map((u) => u.text).filter(Boolean);
  if (cant.length) lines.push(`${isError ? "Also, " : ""}${isError ? "p" : "P"}art of this can't be checked automatically: “${cant.slice(0, 2).join("”, “")}”. Confirm it yourself.`);
  const grades = d.grades ?? [];
  if (grades.length && !cant.length && !lines.length) {
    const mins = [...new Set(grades.map((g) => g.min_grade))];
    lines.push(`Add your grade for ${list(grades.map((g) => g.code)).replace(" or ", " and ")} to check ${mins.length === 1 ? `the ${mins[0]} or better` : "the minimum grade"} this course needs.`);
  }
  if (!lines.length) lines.push(isError ? "Some requisites aren't met yet." : issue.message);

  const tree = d.requisites ? fromResult(d.requisites, d as never) : null;
  const Icon = isError ? AlertTriangle : Info;
  const ov = d.override ?? null;
  const conditions = [...new Set([...(d.unchecked ?? []).map((u) => u.text), ...(ov?.confirmed ?? [])].filter(Boolean))];
  const confirmGrades = () => onConfirmGrades?.(grades.map((g) => ({ code: g.code, grade: g.min_grade })));
  const groups = (d.missing ?? []).map((m) => {
    const cs = m.options.filter((o) => o.kind === "course" && o.code);
    const usable = cs.filter((o) => o.why !== "not_in_catalog");
    const names = (usable.length ? usable : cs).map((o) => o.code!);
    return names.length ? { need: names[0], label: m.need === "all" ? names[0] : `one of ${list(names)}` } : null;
  }).filter((g): g is { need: string; label: string } => !!g);
  const needs = [...groups, ...(ov?.substitutes ?? []).filter((x) => !groups.some((g) => g.need === x.need)).map((x) => ({ need: x.need, label: x.need }))];
  const panel = editing && onOverride && (
    <OverridePanel course={issue.code ?? ""} conditions={conditions} needs={needs} candidates={candidates.filter((c) => c.code !== issue.code)} initial={ov}
      onSave={(o) => { onOverride(issue.code!, o); setEditing(false); }} onCancel={() => setEditing(false)} />
  );
  if (issue.kind === "requisite_overridden" && ov) {
    const parts = overrideParts(ov, d.how === "dismissed");
    return (
      <div ref={ref} role="note" className="mt-1.5 rounded border-l-4 border-ink/30 bg-surface px-2 py-1 text-xs leading-snug text-ink-2">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-1.5 text-left font-semibold hover:text-ink">
          <ShieldCheck size={13} className="shrink-0" aria-hidden /><span className="flex-1">Covered by you</span>
          {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}<span className="sr-only">Details</span>
        </button>
        {open && (
          <div className="mt-1 pl-[19px]">
            <p>{parts.length ? `${parts.join("; ")}.` : "Warning hidden."}{ov.note ? ` Note: ${ov.note}` : ""}</p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {onOverride && <button onClick={() => setEditing(!editing)} aria-expanded={editing} className="text-[12px] font-bold underline-offset-2 hover:text-ink hover:underline">Edit</button>}
              {onOverride && <button onClick={() => onOverride(issue.code!, null)} className="text-[12px] font-bold underline-offset-2 hover:text-ink hover:underline">Undo</button>}
              {decisions && <button onClick={decisions.openAll} className="text-[12px] font-bold underline-offset-2 hover:text-ink hover:underline">All my decisions</button>}
            </div>
            {panel}
            {tree && <div className="mt-1.5 text-ink"><Requisites root={tree} /></div>}
          </div>
        )}
      </div>
    );
  }
  return (
    <div ref={ref} role={isError ? "alert" : "note"} className={`mt-1.5 rounded border-l-4 bg-surface px-2 py-1.5 text-xs leading-snug ${isError ? "border-bad text-warn-ink" : "border-unk text-ink-2"}`}>
      {lines.map((l, i) => <p key={i} className="flex gap-1.5 font-medium">{i === 0 && <Icon size={13} className="mt-px shrink-0" aria-hidden />}<span className={i === 0 ? "" : "pl-[19px]"}>{l}</span></p>)}
      {actions.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5 pl-[19px]">
          {actions.slice(0, 3).map((a) => (
            <button key={a.key} disabled={busy === a.key} onClick={async () => { setBusy(a.key); try { await a.run(); } finally { setBusy(null); } }}
              className="inline-flex items-center gap-1 rounded-md border-2 border-ink/30 bg-surface px-2 py-1 text-[12px] font-bold text-ink hover:bg-tint disabled:opacity-50"><Plus size={12} aria-hidden />{a.text}</button>
          ))}
        </div>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-[19px]">
        {onConfirmGrades && grades.length > 0 && (
          <button onClick={confirmGrades} className="inline-flex items-center gap-1 rounded-md border-2 border-ink/30 bg-surface px-2 py-1 text-[12px] font-bold text-ink hover:bg-tint"><ShieldCheck size={13} aria-hidden />{`I got a ${[...new Set(grades.map((g) => g.min_grade))].join(" / ")} or better in ${list(grades.map((g) => g.code)).replace(" or ", " and ")}`}</button>
        )}
        {onOverride && !editing && (
          <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-[12px] font-bold underline-offset-2 hover:text-ink hover:underline"><ShieldCheck size={13} aria-hidden />{ov ? "Edit my override" : "I have this covered"}</button>
        )}
        {tree && (
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-0.5 text-[12px] font-bold text-ink-2 underline-offset-2 hover:text-ink hover:underline">
            {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}Why?
          </button>
        )}
      </div>
      {panel && <div className="pl-[19px]">{panel}</div>}
      {open && tree && <div className="mt-1.5 pl-[19px] text-ink"><Requisites root={tree} /></div>}
    </div>
  );
}
