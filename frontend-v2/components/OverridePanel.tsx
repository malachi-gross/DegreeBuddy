"use client";
import { useState } from "react";
import { Checkbox, Select } from "@/components/controls";
import type { CourseOverride } from "@/lib/types";

const DEPT = "__dept__";
export interface Candidate { code: string; title: string }

/** "I have this covered": confirm a condition, count a course you took instead, or dismiss. A claim by the student, saved with the plan. */
export default function OverridePanel({ course, conditions, needs, candidates, initial, onSave, onCancel }: {
  course: string;
  conditions: string[];                 // requisite conditions DegreeBuddy cannot check (permission, approval, ...)
  needs: { need: string; label: string }[];   // what is missing: `need` is the course the substitute is recorded against, `label` how the rule reads (one of A, B or C)
  candidates: Candidate[];              // courses in the plan that could stand in
  initial: CourseOverride | null;
  onSave: (o: CourseOverride) => void;
  onCancel: () => void;
}) {
  const [confirmed, setConfirmed] = useState<string[]>(initial?.confirmed ?? []);
  const [subs, setSubs] = useState<Record<string, string>>(() => Object.fromEntries((initial?.substitutes ?? []).map((s) => [s.need, s.taken ?? DEPT])));
  const [note, setNote] = useState(initial?.note ?? "");
  const build = (dismissed: boolean): CourseOverride => ({
    confirmed, dismissed, note: note.trim() || null,
    substitutes: Object.entries(subs).filter(([, v]) => v).map(([need, v]) => ({ need, taken: v === DEPT ? null : v })),
  });
  const none = confirmed.length === 0 && Object.values(subs).every((v) => !v);
  return (
    <div className="mt-2 space-y-3 rounded-lg border-2 border-ink/25 bg-canvas p-3 text-[13px] text-ink">
      <p className="font-bold">Tell DegreeBuddy what you already have for {course}</p>
      {conditions.length > 0 && (
        <div className="space-y-1.5">
          {conditions.map((t) => (
            <Checkbox key={t} checked={confirmed.includes(t)} onChange={(v) => setConfirmed(v ? [...confirmed, t] : confirmed.filter((x) => x !== t))}>
              <span className="font-normal">I have this: <b className="font-semibold">“{t}”</b></span>
            </Checkbox>
          ))}
        </div>
      )}
      {needs.length > 0 && (
        <div className="space-y-2">
          {needs.map(({ need: n, label }) => (
            <div key={n} className="flex flex-wrap items-center gap-2">
              <span>Instead of <b>{label}</b>:</span>
              <Select label={`Course you took instead of ${n}`} value={subs[n] ?? ""} onChange={(v) => setSubs({ ...subs, [n]: v })} className="max-w-full"
                options={[{ value: "", label: "Nothing, it's still needed" }, ...candidates.map((c) => ({ value: c.code, label: `${c.code} (in my plan)`, hint: c.title })), { value: DEPT, label: "My department accepted something else" }]} />
            </div>
          ))}
        </div>
      )}
      <label className="block">
        <span className="font-semibold">Note to yourself <span className="font-normal text-ink-2">(optional)</span></span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Dr. Lee emailed an override on Nov 3"
          className="mt-1 w-full rounded-md border-2 border-ink/40 bg-surface px-2.5 py-1.5 text-[13px]" />
      </label>
      <p className="text-xs text-ink-2">This is your own claim. DegreeBuddy doesn&apos;t verify it and it isn&apos;t an official waiver. Your note stays private; shared plans don&apos;t include overrides.</p>
      <div className="flex flex-wrap gap-2">
        <button disabled={none} onClick={() => onSave(build(false))} className="rounded-md border-2 border-ink bg-ink px-3 py-1.5 text-[13px] font-bold text-on-ink disabled:opacity-40">Save</button>
        <button onClick={() => onSave(build(true))} className="rounded-md border-2 border-ink/40 bg-surface px-3 py-1.5 text-[13px] font-bold hover:bg-tint">Dismiss this warning</button>
        <button onClick={onCancel} className="rounded-md px-3 py-1.5 text-[13px] font-bold text-ink-2 hover:bg-tint">Cancel</button>
      </div>
    </div>
  );
}
