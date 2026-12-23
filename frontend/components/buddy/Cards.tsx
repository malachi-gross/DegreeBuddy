"use client";
import { ArrowRight, Check, CircleAlert, Clock, Minus, Plus, Tag, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SegBar } from "@/components/audit/SegBar";
import { Select } from "@/components/controls";
import { Button } from "@/components/ui";
import type { CourseListCard, Op, PlanChangeCard, ProgressCard, RepliesCard, TermCard } from "@/lib/buddy";
import type { PlannedCourse } from "@/lib/plan";
import type { Slot } from "@/lib/types";

const frame = "buddy-rise overflow-hidden rounded-xl border-2 border-ink bg-surface";
const cr = (n: number) => `${Math.round(n * 10) / 10} cr`;

function CourseLink({ code }: { code: string }) {
  return <Link href={`/catalog/${encodeURIComponent(code)}`} className="font-extrabold hover:underline">{code}</Link>;
}

// ------------------------------------------------------------------ proposal
function OpRow({ o, label }: { o: Op; label: (t?: number) => string }) {
  const icon = o.op === "add" ? <Plus size={13} /> : o.op === "remove" ? <Minus size={13} /> : o.op === "move" ? <ArrowRight size={13} /> : o.op === "set_status" ? <Clock size={13} /> : <Tag size={13} />;
  const tone = o.op === "add" || o.op === "track" ? "bg-ok/15 text-ok" : o.op === "remove" || o.op === "untrack" ? "bg-bad-tint text-bad" : "bg-part/15 text-part";
  let what: React.ReactNode;
  if (o.op === "track" || o.op === "untrack") what = <><b>{o.op === "track" ? "Track" : "Stop tracking"}</b> {o.program_name ?? o.program}</>;
  else if (o.op === "add") what = <><CourseLink code={o.code!} /> <span className="text-ink-2">{o.title}</span> <span className="whitespace-nowrap text-ink-3">· {cr(o.credits ?? 0)} · {label(o.term)}</span></>;
  else if (o.op === "remove") what = <><CourseLink code={o.code!} /> <span className="text-ink-2">{o.title}</span> <span className="whitespace-nowrap text-ink-3">· from {label(o.from_term)}</span></>;
  else if (o.op === "move") what = <><CourseLink code={o.code!} /> <span className="text-ink-2">{label(o.from_term)} → <b className="text-ink">{label(o.term)}</b></span></>;
  else what = <><CourseLink code={o.code!} /> <span className="text-ink-2">mark {(o.status ?? "").replace("_", " ")}</span></>;
  return (
    <li className="flex items-start gap-2 text-[13px] leading-snug">
      <span aria-hidden className={`mt-px grid size-5 shrink-0 place-items-center rounded-md ${tone}`}>{icon}</span>
      <span className="min-w-0">{what}</span>
    </li>
  );
}

export function PlanChange({ card, state, onApply, onDismiss, onUndo, canUndo }: {
  card: PlanChangeCard; state?: "applied" | "dismissed" | "undone"; onApply: () => void; onDismiss: () => void; onUndo: () => void; canUndo: boolean;
}) {
  const label = (t?: number) => (t === undefined ? "" : t < 0 ? "before college" : card.terms[String(t)] ?? `term ${t}`);
  const errs = card.issues.filter((i) => i.severity !== "info");
  return (
    <section aria-label={card.title} className={`${frame} ${state === "dismissed" || state === "undone" ? "opacity-70" : ""}`}>
      <header className="flex items-start gap-2 border-b-2 border-ink bg-tint px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-2">Suggested change</p>
          <h3 className="font-display text-[15px] font-bold leading-snug">{card.title}</h3>
        </div>
        {state === "applied" && <span className="inline-flex items-center gap-1 rounded-md bg-ok px-2 py-0.5 text-xs font-bold text-white"><Check size={12} strokeWidth={3} aria-hidden />Applied</span>}
        {state === "dismissed" && <span className="rounded-md bg-ink/10 px-2 py-0.5 text-xs font-bold text-ink-2">Dismissed</span>}
        {state === "undone" && <span className="rounded-md bg-ink/10 px-2 py-0.5 text-xs font-bold text-ink-2">Undone</span>}
      </header>
      <div className="space-y-3 px-3.5 py-3">
        {card.reason && <p className="text-[13px] leading-snug text-ink-2">{card.reason}</p>}
        <ul className="space-y-1.5">{card.ops.map((o, i) => <OpRow key={i} o={o} label={label} />)}</ul>
        {card.progress.length > 0 && (
          <ul aria-label="Effect on degree progress" className="space-y-1.5 rounded-lg bg-canvas p-2.5">
            {card.progress.map((p) => (
              <li key={p.slug} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                <span className="tabular-nums text-ink-2">{p.before}%</span><ArrowRight size={11} aria-hidden className="text-ink-3" />
                <b className={`tabular-nums ${p.after > p.before ? "text-ok" : p.after < p.before ? "text-bad" : ""}`}>{p.after}%</b>
              </li>
            ))}
          </ul>
        )}
        {card.resolved > 0 && <p className="flex items-center gap-1.5 text-xs font-semibold text-ok"><Check size={13} strokeWidth={3} aria-hidden />Fixes {card.resolved} problem{card.resolved > 1 ? "s" : ""} in your plan</p>}
        {errs.length > 0 && (
          <ul className="space-y-1 rounded-lg border-l-4 border-part bg-warn-bg px-2.5 py-2 text-xs text-warn-ink">
            {errs.map((i, k) => <li key={k} className="flex gap-1.5"><CircleAlert size={13} className="mt-px shrink-0" aria-hidden />{i.message}</li>)}
          </ul>
        )}
        {!state && (
          <div className="flex gap-2 pt-0.5">
            <Button variant="primary" size="sm" onClick={onApply}><Check size={14} aria-hidden />Apply</Button>
            <Button variant="ghost" size="sm" onClick={onDismiss}>Dismiss</Button>
          </div>
        )}
        {state === "applied" && canUndo && <Button variant="secondary" size="sm" onClick={onUndo}><Undo2 size={14} aria-hidden />Undo</Button>}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ courses
export function Courses({ card, slots, inPlan, onAdd }: { card: CourseListCard; slots: Slot[]; inPlan: (code: string) => string | null; onAdd: (c: PlannedCourse) => void }) {
  const [pick, setPick] = useState<Record<string, number>>({});
  return (
    <section aria-label={card.title || "Course suggestions"} className={frame}>
      {card.title && <header className="border-b-2 border-ink bg-tint px-3.5 py-2"><h3 className="font-display text-[15px] font-bold">{card.title}</h3></header>}
      <ul className="divide-y divide-ink/15">
        {card.items.map((c) => {
          const here = inPlan(c.code) ?? c.in_plan;
          const term = pick[c.code] ?? c.term ?? card.term ?? slots[0]?.ordinal ?? 0;
          const slot = slots.find((s) => s.ordinal === term);
          return (
            <li key={c.code} className="px-3.5 py-2.5">
              <div className="flex items-baseline gap-2">
                <CourseLink code={c.code} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">{c.title}</span>
                <span className="shrink-0 text-xs font-bold tabular-nums text-ink-2">{cr(c.credits)}</span>
              </div>
              {c.why && <p className="mt-0.5 text-[13px] leading-snug">{c.why}</p>}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {c.counts_for.map((n) => <span key={n} className="rounded-md bg-accent/15 px-1.5 py-0.5 text-[11px] font-bold text-ink">Counts for {n.replace(/ (Major|Minor)(, [A-Z.]+)?$/, "")}</span>)}
                {c.ready === true && <span className="inline-flex items-center gap-1 rounded-md bg-ok/15 px-1.5 py-0.5 text-[11px] font-bold text-ok"><Check size={11} strokeWidth={3} aria-hidden />Ready in {c.term_label || "your plan"}</span>}
                {c.ready === false && <span className="rounded-md bg-warn-bg px-1.5 py-0.5 text-[11px] font-bold text-warn-ink">Needs {c.needs[0] ?? "a prerequisite"} first</span>}
                {c.ready === null && c.needs[0] && <span className="rounded-md bg-ink/10 px-1.5 py-0.5 text-[11px] font-bold text-ink-2">{c.needs[0]}</span>}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {here ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-ink/10 px-2.5 py-1 text-xs font-bold"><Check size={12} strokeWidth={3} aria-hidden />In your plan · {here}</span>
                ) : (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => onAdd({ code: c.code, title: c.title, credits: c.credits, term, status: "planned", source: "resident" })}><Plus size={14} aria-hidden />Add to {slot?.label ?? "plan"}</Button>
                    <Select label={`Term for ${c.code}`} value={term} onChange={(v) => setPick({ ...pick, [c.code]: v })} className="!py-1 !text-xs" options={slots.map((s) => ({ value: s.ordinal, label: s.label }))} />
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ progress
export function Progress({ card }: { card: ProgressCard }) {
  return (
    <section aria-label="Degree progress" className={`${frame} divide-y divide-ink/15`}>
      {card.items.map((p) => (
        <div key={p.slug} className="space-y-2 px-3.5 py-3">
          <div className="flex items-end gap-3">
            {p.percent != null && <b className="font-display text-3xl leading-none tabular-nums">{p.percent}%</b>}
            <div className="min-w-0 pb-0.5"><p className="truncate text-sm font-bold leading-tight">{p.name}</p><p className="text-xs text-ink-2">{p.percent != null ? "done, in progress or planned" : "No reliable percentage: follow the official catalog page"}</p></div>
          </div>
          {p.percent != null && <SegBar t={p.credits} label={`${p.name} progress`} />}
          {p.next.length > 0 && <ul className="space-y-0.5 text-[13px]">{p.next.map((n, i) => <li key={i} className="flex gap-1.5"><ArrowRight size={13} className="mt-0.5 shrink-0 text-ink-3" aria-hidden />{n}</li>)}</ul>}
        </div>
      ))}
    </section>
  );
}

// ------------------------------------------------------------------ term
const STATUS: Record<string, string> = { completed: "Done", in_progress: "In progress", planned: "" };
export function Term({ card }: { card: TermCard }) {
  const heavy = card.cap != null && card.credits > card.cap;
  return (
    <section aria-label={card.label} className={frame}>
      <header className="flex items-baseline justify-between gap-2 bg-deep px-3.5 py-2 text-white">
        <h3 className="font-display text-[15px] font-bold">{card.label}</h3>
        <span className={`text-xs font-bold uppercase tracking-wide tabular-nums ${heavy ? "text-[#ffc9bd]" : "opacity-85"}`}>{card.credits}{card.cap ? ` / ${card.cap}` : ""} cr{heavy ? " · heavy" : ""}</span>
      </header>
      {card.courses.length === 0 ? <p className="px-3.5 py-2.5 text-[13px] text-ink-3">No courses yet</p> : (
        <ul className="divide-y divide-ink/15">
          {card.courses.map((c) => (
            <li key={c.code} className="flex items-baseline gap-2 px-3.5 py-2 text-[13px]">
              <CourseLink code={c.code} /><span className="min-w-0 flex-1 truncate text-ink-2">{c.title}</span>
              {STATUS[c.status] && <span className="text-[11px] font-bold uppercase text-ink-3">{STATUS[c.status]}</span>}
              <span className="text-xs font-bold tabular-nums text-ink-2">{cr(c.credits)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ quick replies
export function Replies({ card, onPick, disabled }: { card: RepliesCard; onPick: (t: string) => void; disabled: boolean }) {
  return (
    <div className="buddy-rise flex flex-wrap gap-1.5" role="group" aria-label="Suggested replies">
      {card.replies.map((r) => (
        <button key={r} disabled={disabled} onClick={() => onPick(r)} className="rounded-full border-2 border-ink px-3 py-1 text-[13px] font-semibold hover:bg-tint disabled:opacity-50">
          {r}
        </button>
      ))}
    </div>
  );
}
