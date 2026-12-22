"use client";
import { createContext, useContext, useEffect } from "react";
import { ShieldCheck, X } from "lucide-react";
import type { PlannedCourse } from "@/lib/plan";
import type { CourseOverride } from "@/lib/types";

/** Lets a "Covered by you" note open the decisions list, and the list send you back to a course's note to edit it. */
export interface DecisionsApi { focus: string | null; openAll: () => void; edit: (code: string) => void; clearFocus: () => void }
export const DecisionsContext = createContext<DecisionsApi | null>(null);
export const useDecisions = () => useContext(DecisionsContext);

export const hasOverride = (o?: CourseOverride | null) => !!o && (o.dismissed || o.confirmed.length > 0 || o.substitutes.length > 0);
export const decisionCount = (courses: PlannedCourse[]) => courses.filter((c) => hasOverride(c.override) || c.grade_floor).length;

/** The parts of one override, in plain words. */
export function overrideParts(ov: CourseOverride, includeDismissed = true): string[] {
  return [
    ...ov.confirmed.map((t) => `you confirmed “${t}”`),
    ...ov.substitutes.map((x) => x.taken ? `${x.taken} counts in place of ${x.need}` : `your department accepted something else for ${x.need}`),
    ...(ov.dismissed && includeDismissed ? ["warning dismissed"] : []),
  ];
}

/** Everything the student has confirmed or dismissed, in one place, with a way to change each. */
export default function DecisionsPanel({ courses, highlight, onEdit, onUndo, onClearGrade, onClose }: {
  courses: PlannedCourse[]; highlight?: string | null;
  onEdit: (code: string) => void; onUndo: (code: string) => void; onClearGrade: (code: string) => void; onClose: () => void;
}) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  const rows = courses.filter((c) => hasOverride(c.override) || c.grade_floor);
  const btn = "text-[13px] font-bold underline-offset-2 hover:underline";
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/40 print:hidden" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Your decisions" className="flex h-full w-full max-w-md flex-col border-l-2 border-ink bg-canvas shadow-pop max-sm:max-w-none">
        <div className="flex items-start justify-between gap-3 border-b-2 border-ink/20 p-4">
          <div>
            <h2 className="font-display text-xl font-bold">Your decisions</h2>
            <p className="mt-0.5 text-[13px] text-ink-2">What you&apos;ve told DegreeBuddy about your own courses. These are your claims, not verified, and stay private; shared plans don&apos;t include them.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg border-2 border-ink bg-surface p-2 hover:bg-tint"><X size={16} /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {rows.length === 0 && <p className="text-sm text-ink-2">Nothing yet. When a warning says a requisite can&apos;t be checked, “I have this covered” and “I got a C or better in…” save your answer here.</p>}
          {rows.map((c) => (
            <section key={c.code} className={`rounded-lg border-2 bg-surface p-3 ${highlight === c.code ? "border-ink" : "border-ink/25"}`}>
              <h3 className="font-bold">{c.code} <span className="font-normal text-ink-2">{c.title}</span></h3>
              {hasOverride(c.override) && (
                <div className="mt-1.5 text-[13px]">
                  <p className="flex gap-1.5"><ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden /><span>Requisites: {overrideParts(c.override!).join("; ")}.{c.override!.note ? ` Note: ${c.override!.note}` : ""}</span></p>
                  <div className="mt-1 flex gap-3 pl-5"><button onClick={() => onEdit(c.code)} className={btn}>Edit</button><button onClick={() => onUndo(c.code)} className={btn}>Undo</button></div>
                </div>
              )}
              {c.grade_floor && (
                <div className="mt-1.5 text-[13px]">
                  <p className="flex gap-1.5"><ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden /><span>Grade: you earned a {c.grade_floor} or better.</span></p>
                  <div className="mt-1 pl-5"><button onClick={() => onClearGrade(c.code)} className={btn}>Undo</button></div>
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
