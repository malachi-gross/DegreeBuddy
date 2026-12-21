"use client";
import { ClipboardPaste, Check, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import type { Slot } from "@/lib/types";
import type { PlannedCourse } from "@/lib/plan";
import { Select } from "./controls";
import { Button } from "./ui";

const CODE = /\b([A-Za-z]{1,5})[\s -]?(\d{3}[A-Za-z]?)\b/g;
const TERM = /\b(fall|spring|summer|winter)\s+(20\d\d)\b/i;

interface Found { code: string; title: string; credits: number; term: number }
interface Parsed { codes: { code: string; term: number | null }[] }

/** Pull course codes out of free text. A line like "Fall 2025" sets the term for the codes that follow it. */
export function parseCourseText(text: string, slots: Slot[]): Parsed {
  const seen = new Set<string>(); const codes: Parsed["codes"] = [];
  let term: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    const t = line.match(TERM);
    if (t) { const label = `${t[1][0].toUpperCase()}${t[1].slice(1).toLowerCase()} ${t[2]}`; term = slots.find((s) => s.label === label)?.ordinal ?? null; }
    for (const m of line.matchAll(CODE)) {
      const code = `${m[1].toUpperCase()} ${m[2].toUpperCase()}`;
      if (TERM.test(m[0]) || seen.has(code)) continue;
      seen.add(code); codes.push({ code, term });
    }
  }
  return { codes };
}

/** Paste a transcript, a schedule or a plain list of courses; matches each code against the catalog and adds the ones found. */
export default function ImportDialog({ edition, slots, have, onImport, onClose }: {
  edition: number; slots: Slot[]; have: Set<string>; onImport: (cs: PlannedCourse[]) => void; onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [dflt, setDflt] = useState<number>(-1);
  const [state, setState] = useState<{ found: Found[]; missing: string[]; dupes: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"completed" | "planned">("completed");

  const check = async () => {
    setBusy(true);
    const { codes } = parseCourseText(text, slots);
    const res = await Promise.allSettled(codes.map((c) => api.course(edition, c.code)));
    const found: Found[] = [], missing: string[] = [], dupes: string[] = [];
    res.forEach((r, i) => {
      const c = codes[i];
      if (r.status !== "fulfilled") { missing.push(c.code); return; }
      if (have.has(r.value.code)) { dupes.push(r.value.code); return; }
      found.push({ code: r.value.code, title: r.value.title, credits: r.value.credits[0], term: c.term ?? dflt });
    });
    setState({ found, missing, dupes }); setBusy(false);
  };
  const add = () => {
    if (!state) return;
    onImport(state.found.map((f) => ({ code: f.code, title: f.title, credits: f.credits, term: f.term, status: f.term < 0 ? "completed" : status, source: f.term < 0 ? "by_exam" : "resident" } as PlannedCourse)));
    onClose();
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Import courses" className="fixed inset-0 z-30 grid place-items-center bg-ink/40 p-4 print:hidden" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-xl border-2 border-ink bg-surface shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><ClipboardPaste size={18} aria-hidden /></span>
          <div className="flex-1"><h2 className="text-xl font-bold leading-tight">Import courses</h2><p className="mt-0.5 text-sm text-ink-2">Paste your transcript, a schedule or a list of course codes. We find the codes and match them to the catalog.</p></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="space-y-4 p-5">
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-ink-2">Paste here</span>
            <textarea value={text} onChange={(e) => { setText(e.target.value); setState(null); }} rows={7} autoFocus placeholder={"Fall 2026\nCOMP 110  Intro to Programming\nMATH 231\n\nSpring 2027\nCOMP 210, MATH 232"}
              className="w-full rounded-md border-2 border-ink bg-canvas px-3 py-2 font-mono text-sm" /></label>
          <p className="text-xs text-ink-2">Tip: put a line like “Fall 2026” above a group of courses to place them in that term.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Select label="Where to put courses without a term" prefix="Default" value={dflt} onChange={setDflt} options={[{ value: -1, label: "Before college (done)" }, ...slots.map((s) => ({ value: s.ordinal, label: s.label }))]} />
            <Select label="Status for courses in a term" prefix="Mark as" value={status} onChange={setStatus} options={[{ value: "completed", label: "Completed" }, { value: "planned", label: "Planned" }]} />
            <Button variant="primary" onClick={check} disabled={busy || !text.trim()}>{busy ? "Checking…" : "Find courses"}</Button>
          </div>
          {state && (
            <div role="status" className="space-y-3">
              <div className="rounded-lg border-2 border-ok/50 bg-gen/50 px-4 py-3">
                <b className="flex items-center gap-2"><Check size={16} aria-hidden />{state.found.length} course{state.found.length === 1 ? "" : "s"} ready to add</b>
                {state.found.length > 0 && <ul className="mt-2 grid gap-x-4 gap-y-0.5 text-sm sm:grid-cols-2">{state.found.map((f) => <li key={f.code}><b>{f.code}</b> <span className="text-ink-2">{f.title}</span></li>)}</ul>}
              </div>
              {state.dupes.length > 0 && <p className="text-sm text-ink-2">Already in your plan: {state.dupes.join(", ")}.</p>}
              {state.missing.length > 0 && <p className="flex items-start gap-2 rounded-lg border-2 border-part bg-warn-bg px-4 py-2.5 text-sm"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" /><span>Not in this catalog, so skipped: {state.missing.join(", ")}.</span></p>}
              <Button variant="primary" size="lg" onClick={add} disabled={!state.found.length}>Add {state.found.length} to my plan</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
