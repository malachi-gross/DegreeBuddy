"use client";
import { AlertTriangle, CalendarCheck, LifeBuoy, Plus } from "lucide-react";
import type { Plan, PlannedCourse } from "@/lib/plan";
import type { Issue, Slot } from "@/lib/types";
import { Button } from "./ui";

/** The first thing on the page: what to register for next, what is wrong with it, and what last term still needs from the student. */
export default function RightNow({ plan, slots, issues, unit, onStatus, onAdd, onBackup }: {
  plan: Plan; slots: Slot[]; issues: Issue[]; unit: string; onStatus: (codes: string[], s: PlannedCourse["status"]) => void; onAdd: (term: number) => void; onBackup?: (term: number) => void;
}) {
  const by = (t: number) => plan.courses.filter((c) => c.term === t);
  const next = slots.find((s) => s.open !== false && (!s.optional || by(s.ordinal).length > 0));
  const begun = slots.filter((s) => s.open === false && by(s.ordinal).some((c) => c.status === "planned" && !c.placeholder));
  const latest = [...slots].reverse().find((s) => s.open === false && !s.optional);
  if (!next && !begun.length) return null;
  const courses = next ? by(next.ordinal) : [];
  const real = courses.filter((c) => !c.placeholder), blank = courses.filter((c) => c.placeholder).reduce((s, c) => s + c.credits, 0);
  const credits = courses.reduce((s, c) => s + c.credits, 0);
  const wrong = next ? [...new Set(issues.filter((i) => i.term === next.ordinal && i.severity === "error" && i.code).map((i) => i.code!))] : [];
  return (
    <section aria-label="Right now" className="mb-4 space-y-3 rounded-xl bg-surface p-4 shadow-card sm:px-6 print:hidden">
      {begun.map((s) => {
        const todo = by(s.ordinal).filter((c) => c.status === "planned" && !c.placeholder).map((c) => c.code);
        return (
          <div key={s.ordinal} className="rounded-lg border-2 border-part bg-warn-bg px-3.5 py-2.5 text-sm">
            <p><strong>{s.label} has started.</strong> {todo.join(", ")} {todo.length > 1 ? "are" : "is"} still marked as planned.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {s.ordinal === latest?.ordinal && <Button variant="secondary" onClick={() => onStatus(todo, "in_progress")}>I&apos;m taking {todo.length > 1 ? "them" : "it"} now</Button>}
              <Button variant="secondary" onClick={() => onStatus(todo, "completed")}>I finished {todo.length > 1 ? "them" : "it"}</Button>
            </div>
          </div>
        );
      })}
      {next && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="font-display text-xl font-bold">Next: {next.label}</h2>
            <p className="mt-0.5 text-sm text-ink-2">{real.length ? <><b className="text-ink">{real.map((c) => c.code).join(", ")}</b>. {credits} {unit}{blank > 0 && `, ${blank} still to choose`}.</> : blank > 0 ? `${blank} ${unit} still to choose.` : "Nothing planned yet."}</p>
            {wrong.length > 0 && <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-warn-ink"><AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden />Fix before you register: {wrong.join(", ")}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {real.length > 0 ? <>
              <Button variant="primary" href="/register"><CalendarCheck size={15} aria-hidden />Get ready to register</Button>
              {onBackup && <Button variant="secondary" onClick={() => onBackup(next.ordinal)}><LifeBuoy size={15} aria-hidden />Check backups</Button>}
            </> : <Button variant="secondary" onClick={() => onAdd(next.ordinal)}><Plus size={15} aria-hidden />Add a course</Button>}
          </div>
        </div>
      )}
    </section>
  );
}
