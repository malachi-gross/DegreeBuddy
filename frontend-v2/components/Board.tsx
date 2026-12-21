"use client";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { GripVertical, Plus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Plan, PlannedCourse } from "@/lib/plan";
import type { Issue, Slot } from "@/lib/types";

export interface Tag { label: string; bg: string }
interface Props {
  plan: Plan;
  slots: Slot[];                                  // the terms to draw (already trimmed)
  suggested?: Set<string>;                        // codes shown as an unaccepted auto-plan preview (read-only)
  tagFor: (code: string) => Tag;
  issues: Issue[];
  onMove: (code: string, term: number) => void;
  onRemove: (code: string) => void;
  onAdd: (term: number) => void;
  onStatus: (code: string, s: PlannedCourse["status"]) => void;
}

function CourseCard({ c, tag, warnings, onRemove, onStatus, overlay, suggested }: { c: PlannedCourse; tag: Tag; warnings: Issue[]; onRemove?: () => void; onStatus?: (s: PlannedCourse["status"]) => void; overlay?: boolean; suggested?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: c.code, disabled: overlay || suggested });
  const errs = warnings.filter((w) => w.severity === "error");
  return (
    <article ref={overlay ? undefined : setNodeRef} style={{ background: tag.bg, opacity: isDragging ? 0.35 : 1 }}
      className={`group flex flex-col gap-1 rounded-[18px] px-3.5 py-3 shadow-card transition-shadow hover:shadow-pop ${errs.length ? "ring-2 ring-bad" : ""} ${overlay ? "shadow-xl" : ""} ${suggested ? "outline-dashed outline-2 -outline-offset-2 outline-ink/40" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        {suggested ? <span className="shrink-0 whitespace-nowrap text-[15px] font-bold">{c.placeholder ? "Elective" : c.code}</span> : (
          <button {...listeners} {...attributes} aria-label={`Move ${c.placeholder ? "free elective" : c.code}. Press space to pick up, arrow keys to move, space to drop.`}
            className="flex shrink-0 cursor-grab touch-none items-center gap-0.5 whitespace-nowrap text-left text-[15px] font-bold active:cursor-grabbing"><GripVertical size={14} className="-ml-1 opacity-40 group-hover:opacity-80" aria-hidden />{c.placeholder ? "Elective" : c.code}</button>
        )}
        <span className="ml-auto" />
        {onRemove && !suggested && (
          <button onClick={onRemove} aria-label={`Remove ${c.code}`} className="print:hidden rounded-full p-0.5 opacity-60 hover:bg-white/70 hover:opacity-100 focus-visible:opacity-100">
            <X size={15} />
          </button>
        )}
      </div>
      <span className="w-fit max-w-full truncate rounded-full bg-white/70 px-2.5 py-0.5 text-[11px] font-semibold" title={tag.label}>{tag.label}</span>
      {c.placeholder ? <span className="text-sm leading-snug">{c.title}</span> : <Link href={`/catalog/${encodeURIComponent(c.code)}`} className="text-sm leading-snug hover:underline">{c.title}</Link>}
      <div className="flex items-center justify-between text-xs text-ink-3">
        <span>{c.credits} credits{c.term < 0 ? " · earned" : ""}</span>
        {c.term >= 0 && onStatus && !suggested && !c.placeholder && (
          <label className="flex items-center gap-1">
            <span className="sr-only">Status of {c.code}</span>
            <select value={c.status} onChange={(e) => onStatus(e.target.value as PlannedCourse["status"])} className="rounded-full bg-white/70 px-2 py-0.5 text-xs">
              <option value="planned">Planned</option><option value="in_progress">In progress</option><option value="completed">Done</option>
            </select>
          </label>
        )}
      </div>
      {warnings.map((w, i) => (
        <div key={i} role={w.severity === "error" ? "alert" : "note"} className="mt-1 rounded-xl bg-white px-2.5 py-1.5 text-xs font-medium leading-snug text-warn-ink">
          {w.severity === "error" ? requisiteHint(w) : w.message}
        </div>
      ))}
    </article>
  );
}

interface ReqResult { status?: string; text?: string; type?: string; children?: ReqResult[] }
function requisiteHint(w: Issue): string {
  const r = (w.detail?.requisites ?? null) as ReqResult | null;
  if (!r) return "Check the course page for requisites.";
  const missing: string[] = [];
  const walk = (n: ReqResult) => {
    if (n.status !== "unsatisfied" && n.status !== "partial") return;
    if (!n.children?.length || n.type === "any_of") { missing.push(n.type === "any_of" ? (n.children ?? []).map((c) => c.text).filter(Boolean).slice(0, 4).join(" or ") : n.text ?? ""); return; }
    n.children.forEach(walk);
  };
  walk(r);
  const list = missing.filter(Boolean).slice(0, 3).join("; ");
  return list ? `Needs ${list} in an earlier term.` : "Check the course page for requisites.";
}

function TermColumn({ term, label, credits, children, onAdd, wide, cap, extra, locked, empty }: { term: number; label: string; credits: number; children: React.ReactNode; onAdd: () => void; wide?: boolean; cap?: number; extra?: boolean; locked?: boolean; empty?: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `t:${term}`, disabled: locked });
  const heavy = term >= 0 && cap !== undefined && credits > cap;
  const pct = cap ? Math.min(100, Math.round((credits / cap) * 100)) : 0;
  return (
    <section ref={setNodeRef} aria-label={label} className={`flex min-w-0 flex-col gap-2 rounded-[24px] p-3 transition-all ${isOver ? "bg-white shadow-[0_0_0_2px_var(--color-accent)]" : extra ? "bg-[#fff6ea]/80" : "bg-white/65"} ${wide ? "md:col-span-2 xl:col-span-4" : ""}`}>
      <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
        <h2 className="min-w-0 text-base font-semibold leading-snug">{label}</h2>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`text-[13px] ${heavy ? "font-semibold text-warn-ink" : "text-ink-2"}`}>{credits}{cap ? ` / ${cap}` : ""} cr{heavy ? " · heavy" : ""}</span>
          {empty && !locked && (
            <button onClick={onAdd} aria-label={`Add course to ${label}`} className="print:hidden grid h-8 w-8 place-items-center rounded-full bg-ink/5 text-ink-3 hover:bg-ink/10"><Plus size={16} aria-hidden /></button>
          )}
        </div>
      </div>
      {cap !== undefined && !empty && <div aria-hidden className="mx-1.5 h-1.5 rounded-full bg-ink/[0.07]"><div className={`h-1.5 rounded-full ${heavy ? "bg-bad" : "bg-accent"}`} style={{ width: `${pct}%` }} /></div>}
      {!empty && <div className={wide ? "grid gap-2 sm:grid-cols-2 lg:grid-cols-4" : "flex flex-col gap-2"}>{children}</div>}
      {!locked && !empty && (
        <button onClick={onAdd} className="print:hidden rounded-[18px] bg-ink/5 py-2.5 text-sm font-semibold text-ink-3 hover:bg-ink/10">
          <Plus size={15} className="mr-1 inline" aria-hidden />Add course
        </button>
      )}
    </section>
  );
}

export default function Board({ plan, slots, suggested, tagFor, issues, onMove, onRemove, onAdd, onStatus }: Props) {
  const locked = !!suggested?.size;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const [active, setActive] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const by = (t: number) => plan.courses.filter((c) => c.term === t);
  const issuesFor = (c: PlannedCourse) => issues.filter((i) => i.code === c.code && i.term === c.term && i.kind !== "credit_load");
  const loadIssues = (t: number) => issues.filter((i) => i.kind === "credit_load" && i.term === t && i.severity === "warning");

  function end(e: DragEndEvent) {
    setActive(null);
    const over = e.over?.id;
    if (typeof over !== "string" || !over.startsWith("t:")) return;
    const term = Number(over.slice(2)), code = String(e.active.id);
    if (plan.courses.find((c) => c.code === code)?.term !== term) { onMove(code, term); setLive(`${code} moved to ${term < 0 ? "before college" : slots.find((x) => x.ordinal === term)?.label ?? "another term"}`); }
  }
  const dragged = plan.courses.find((c) => c.code === active);
  const render = (t: number) => by(t).map((c) => <CourseCard key={c.code} c={c} tag={c.placeholder ? { label: "Free", bg: "#eef1f6" } : tagFor(c.code)} warnings={issuesFor(c)} suggested={suggested?.has(c.code)}
    onRemove={() => onRemove(c.code)} onStatus={(st) => onStatus(c.code, st)} />);
  const sum = (t: number) => by(t).reduce((x, c) => x + c.credits, 0);
  const shown = slots.filter((sl) => !sl.optional || plan.showSummers || by(sl.ordinal).length > 0);

  return (
    <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setActive(String(e.active.id))} onDragEnd={end} onDragCancel={() => setActive(null)}>
      <div className="sr-only" aria-live="polite">{live}</div>
      <div className="grid items-start gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        <TermColumn term={-1} wide empty={by(-1).length === 0} label="Credit before college (AP, placement, transfer)" credits={sum(-1)} locked={locked} onAdd={() => onAdd(-1)}>{render(-1)}</TermColumn>
        {shown.map((sl) => (
          <TermColumn key={sl.ordinal} empty={by(sl.ordinal).length === 0 && loadIssues(sl.ordinal).length === 0} term={sl.ordinal} label={sl.label} credits={sum(sl.ordinal)} cap={sl.credit_max} extra={sl.optional} locked={locked} onAdd={() => onAdd(sl.ordinal)}>
            {render(sl.ordinal)}
            {loadIssues(sl.ordinal).map((i, k) => <p key={k} className="px-1.5 text-xs text-warn-ink">{i.message}</p>)}
          </TermColumn>
        ))}
      </div>
      <DragOverlay>{dragged ? <CourseCard c={dragged} tag={dragged.placeholder ? { label: "Free", bg: "#eef1f6" } : tagFor(dragged.code)} warnings={[]} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
