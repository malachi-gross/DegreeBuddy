"use client";
import { useMutation } from "@tanstack/react-query";
import { Sparkles, Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { toStudent, type Plan } from "@/lib/plan";
import type { GeneratedPlan, PlanOptions } from "@/lib/types";
import { Select, Checkbox, RadioRow } from "@/components/controls";

const DEFAULTS: PlanOptions = { regular_terms: 8, summers: "avoid", load: "balanced", lock_planned: true };

function Choice<T extends string>({ name, value, onChange, options }: { name: string; value: T; onChange: (v: T) => void; options: { v: T; label: string; hint: string }[] }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-sm font-semibold">{name}</legend>
      {options.map((o) => (
        <RadioRow key={o.v} name={name} checked={value === o.v} onChange={() => onChange(o.v)}>
          <span className="font-semibold">{o.label}</span><span className="block text-xs text-ink-2">{o.hint}</span>
        </RadioRow>
      ))}
    </fieldset>
  );
}

export default function AutoPlan({ edition, plan, programs, leftOut, names, seasons, unit, lightCap, maxChoices, onPreview, onClose }: {
  edition: number; seasons: string[]; unit: string; lightCap: number; maxChoices: number[]; plan: Plan; programs: string[]; leftOut: string[]; names: Record<string, string>; onPreview: (r: GeneratedPlan, o: PlanOptions) => void; onClose: () => void;
}) {
  const [opt, setOpt] = useState<PlanOptions>(DEFAULTS);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  const run = useMutation({ mutationFn: (move: string[] = []) => api.generate(edition, toStudent(plan), programs, { ...opt, move }) });
  const [long, setLong] = useState(false);              // past the usual time: most likely waiting in line behind other students
  useEffect(() => { if (!run.isPending) return; const t = setTimeout(() => setLong(true), 20_000); return () => { clearTimeout(t); setLong(false); }; }, [run.isPending]);
  const working = long ? "Many students are planning right now. You’re in line…" : "Planning… this can take up to 20 seconds";
  const r = run.data;
  const usable = r && (r.status === "ok" || r.status === "verified_with_gaps");
  const flagged = r?.items.filter((i) => i.flags.length) ?? [];
  const stuck = r && !usable ? r.conflicts ?? [] : [];
  const moved = run.variables ?? [];
  const blank = r?.blank_credits ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 pt-[6vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Auto-plan" className="w-full max-w-xl space-y-4 rounded-xl bg-surface p-5 border-2 border-ink shadow-pop">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-semibold"><Sparkles size={18} aria-hidden />Auto-plan</h2>
            <p className="text-sm text-ink-2">Plans the courses still needed for {programs.map((p) => names[p] ?? p).join(", ")}. {opt.lock_planned ? "Your finished and placed courses stay where they are." : "Courses you finished stay where they are. Courses you placed in future terms may be moved or replaced."}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 hover:bg-canvas"><X size={18} /></button>
        </div>

        {leftOut.length > 0 && (
          <p role="note" className="rounded-lg border-2 border-part bg-warn-bg px-3.5 py-2.5 text-sm"><strong>Not included: {leftOut.map((p) => names[p] ?? p).join(", ")}.</strong> We could not read {leftOut.length > 1 ? "their" : "its"} requirements well enough to plan from. Add those courses yourself, using the official catalog page and your advisor.</p>
        )}

        {!r && (
          <>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-canvas px-3.5 py-2.5 text-sm font-semibold">Finish within
              <Select label="Finish within" value={opt.regular_terms} onChange={(n) => setOpt({ ...opt, regular_terms: n })}
                options={[4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: `${n} regular terms${n === 8 ? " (four years)" : ""}` }))} />
            </div>
            <Choice name="Summers" value={opt.summers} onChange={(v) => setOpt({ ...opt, summers: v })} options={[
              { v: "no", label: "Don’t plan summers", hint: "Only fall and spring." },
              { v: "avoid", label: "Only if needed", hint: "Use a summer only when it saves a regular term." },
              { v: "use", label: "Use summers", hint: "Spread courses over summers too." }]} />
            <Choice name="Course load" value={opt.load} onChange={(v) => setOpt({ ...opt, load: v })} options={[
              { v: "balanced", label: "Balanced", hint: "Even loads across the terms you have." },
              { v: "light", label: "Lighter", hint: `No more than ${lightCap} ${unit} in a regular term.` },
              { v: "fast", label: "Fastest", hint: "Fewest terms, heavier loads up front." }]} />
            <fieldset className="space-y-2 rounded-lg border-2 border-ink/15 p-3.5">
              <legend className="px-1 text-sm font-semibold">Your preferences <span className="font-normal text-ink-2">(optional)</span></legend>
              <div className="flex items-center justify-between gap-3 text-sm font-semibold">Most {unit} in any term
                <Select label={`Most ${unit} in any term`} value={opt.max_credits ?? 0} onChange={(n) => setOpt({ ...opt, max_credits: n || null })}
                  options={[{ value: 0, label: "No limit set" }, ...maxChoices.map((n) => ({ value: n, label: `${n} ${unit}` }))]} />
              </div>
              {seasons.filter((s) => s !== "summer").map((s) => (
                <Checkbox key={s} checked={opt.light_seasons?.includes(s as "fall") ?? false}
                  onChange={(v) => setOpt({ ...opt, light_seasons: v ? [...(opt.light_seasons ?? []), s as "fall"] : (opt.light_seasons ?? []).filter((x) => x !== s) })}>
                  Keep {s} terms light <span className="text-xs text-ink-2">({lightCap} {unit} or fewer)</span>
                </Checkbox>
              ))}
            </fieldset>
            <Checkbox checked={opt.lock_planned} onChange={(v) => setOpt({ ...opt, lock_planned: v })}>Keep the courses I have already placed in future terms</Checkbox>
            {run.error && <p role="alert" className="rounded-2xl bg-bad-bg px-3.5 py-2.5 text-sm text-warn-ink">{(run.error as Error).message}</p>}
            <button onClick={() => run.mutate([])} disabled={run.isPending} className="w-full rounded-md bg-ink py-3 font-semibold text-on-ink disabled:opacity-60">{run.isPending ? working : "Generate plan"}</button>
          </>
        )}

        {r && (
          <div className="space-y-3">
            <p role={usable ? "status" : "alert"} className={`rounded-2xl px-3.5 py-3 text-sm ${usable ? "bg-gen" : "bg-bad-bg text-warn-ink"}`}>
              <strong>{usable ? (r.complete && !blank ? "Plan ready." : "Partial plan.") : stuck.length ? "Your plan needs a fix first." : r.status === "infeasible" ? "No plan fits." : "We could not build a plan we trust."}</strong> {r.message}
            </p>
            {stuck.length > 0 && (
              <div className="space-y-2.5 text-sm">
                <ul className="list-disc space-y-1 pl-5">{stuck.map((c) => <li key={c.code}><strong>{c.code}</strong>: {c.text}.</li>)}</ul>
                <p className="text-ink-2">We can keep {stuck.length > 1 ? "these courses" : "this course"} in your plan and move {stuck.length > 1 ? "them" : "it"} to a term that works. You will see the result before anything is saved.</p>
                <button onClick={() => run.mutate([...new Set([...moved, ...stuck.map((c) => c.code)])])} disabled={run.isPending} className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink py-3 font-semibold text-on-ink disabled:opacity-60"><Wrench size={15} aria-hidden />{run.isPending ? "Fixing…" : stuck.length > 1 ? "Fix these for me" : "Fix this for me"}</button>
              </div>
            )}
            {usable && moved.length > 0 && <p className="text-sm">Moved to a term that works: <strong>{r.items.filter((i) => i.code && moved.includes(i.code)).map((i) => i.code).join(", ")}</strong>.</p>}
            {usable && <p className="text-sm">{r.items.filter((i) => i.kind === "course").length} courses over {r.terms_used} regular terms.{blank > 0 && <> <strong>{blank} {unit} are blank</strong>: free electives you still have to choose. They are a good place for a minor.</>}</p>}
            {usable && flagged.length > 0 && (
              <div className="rounded-2xl bg-prog-3/60 px-3.5 py-2.5 text-sm"><strong>Check {flagged.length === 1 ? "this one" : "these"} before you count on {flagged.length === 1 ? "it" : "them"}.</strong>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">{flagged.map((i) => <li key={`${i.code}-${i.term}`}><b>{i.code}</b>: {i.flags.join(" ")}</li>)}</ul></div>
            )}
            {r.assumptions.length > 0 && (
              <details className="text-sm"><summary className="cursor-pointer font-semibold">What this plan assumes ({r.assumptions.length})</summary>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-ink-2">{r.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul></details>
            )}
            {(r.offering_notes?.length ?? 0) > 0 && (
              <div role="note" className="rounded-2xl bg-warn-bg px-3.5 py-2.5 text-sm">
                <strong>Keep a backup for {r.offering_notes!.length === 1 ? "this course" : "these courses"}.</strong>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">{r.offering_notes!.map((n) => <li key={n.code}><b>{n.code}</b>: {n.text}</li>)}</ul>
              </div>
            )}
            {usable && !r.assumptions.some((a) => a.startsWith("Offering history")) && <p className="text-xs text-ink-2">Check the schedule of classes before you register: this plan does not know which terms each course runs.</p>}
            <div className="flex gap-2">
              {usable && <button onClick={() => onPreview(r, { ...opt, move: moved })} className="flex-1 rounded-md bg-ink py-3 font-semibold text-on-ink">Preview on the board</button>}
              <button onClick={() => run.reset()} className="flex-1 rounded-md bg-canvas py-3 font-semibold">Change options</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
