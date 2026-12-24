"use client";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { ChevronDown, ChevronRight, CircleCheck, Circle, Clock, Ellipsis, GripVertical, LifeBuoy, Plus, X } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { useSchool } from "@/app/providers";
import { beforeLabel, type Plan, type PlannedCourse } from "@/lib/plan";
import type { CourseOverride, Issue, Slot } from "@/lib/types";
import { Select } from "@/components/controls";
import ReqWarning from "@/components/ReqWarning";

/** What this school calls credits ("credits" or "units"); the board writes the short form next to every number. */
export const UnitContext = createContext<string>("credits");
const short = (u: string) => (u === "credits" ? "cr" : u);
const amount = (n: number, u: string) => `${n} ${u === "units" && n === 1 ? "unit" : short(u)}`;

export interface Tag { label: string; color: string }     // color: a solid CSS color that marks the program (or Gen Ed / elective) a course counts toward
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
  onAddCourse?: (c: PlannedCourse) => void;       // the one-click fixes in requisite warnings
  onOverride?: (code: string, o: CourseOverride | null) => void;
  onConfirmGrades?: (items: { code: string; grade: string }[]) => void;
  onSwap?: (code: string) => void;                // "can't get into this class"
  onOpen?: (code: string) => void;                // "why is this here", move, remove: the dialog behind the … button
  onBackup?: (term: number) => void;              // "what if I don't get in" for one term
}

const FREE_TAG: Tag = { label: "Elective", color: "#9aa3b2" };     // same label and color as courses that count toward no program
const STATUS_ICON = { planned: <Circle size={15} />, in_progress: <Clock size={15} />, completed: <CircleCheck size={15} /> } as const;

function CourseRow({ onOpen, onSwap, c, tag, warnings, slots, candidates, onOverride, onConfirmGrades, onMoveCourse, onAddCourse, onRemove, onStatus, overlay, suggested }: { onOpen?: () => void; onSwap?: () => void; c: PlannedCourse; tag: Tag; warnings: Issue[]; candidates?: { code: string; title: string }[]; onOverride?: (code: string, o: CourseOverride | null) => void; onConfirmGrades?: (items: { code: string; grade: string }[]) => void; slots?: Slot[]; onMoveCourse?: (code: string, term: number) => void; onAddCourse?: (c: PlannedCourse) => void; onRemove?: () => void; onStatus?: (s: PlannedCourse["status"]) => void; overlay?: boolean; suggested?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: c.code, disabled: overlay || suggested });
  const errs = warnings.filter((w) => w.severity === "error");
  const name = c.placeholder ? "Free elective" : c.code;
  return (
    <article ref={overlay ? undefined : setNodeRef} style={{ opacity: isDragging ? 0.35 : 1, borderLeftColor: tag.color }} title={tag.label}
      className={`group relative border-l-[5px] px-3 py-2 ${overlay ? "rounded-md border-2 border-ink bg-surface shadow-pop" : "border-t border-t-ink/15 first:border-t-0"} ${errs.length ? "bg-bad-tint" : "bg-surface"} ${suggested ? "outline-dashed outline-2 -outline-offset-2 outline-ink/40" : ""}`}>
      <div className="flex items-center gap-1.5">
        {suggested ? <span className="whitespace-nowrap text-[14px] font-extrabold">{name}</span> : (
          <button {...listeners} {...attributes} aria-label={`Drag ${name} to another term. The … button next to it also moves it.`}
            className="flex min-w-0 cursor-grab touch-none items-center gap-0.5 overflow-hidden whitespace-nowrap text-left text-[14px] font-extrabold active:cursor-grabbing"><GripVertical size={13} className="-ml-1.5 shrink-0 opacity-30 group-hover:opacity-80" aria-hidden />{name}</button>
        )}
        <span className="ml-auto shrink-0 whitespace-nowrap text-xs font-bold tabular-nums text-ink-2">{amount(c.credits, useContext(UnitContext))}</span>
        {c.term >= 0 && onStatus && !suggested && !c.placeholder && (
          <Select label={`Status of ${c.code}`} value={c.status} onChange={onStatus} icon={STATUS_ICON[c.status]} className={`!p-1 ${c.status === "planned" ? "text-ink-2" : c.status === "completed" ? "!text-ok" : "!text-part"}`}
            options={[{ value: "planned", label: "Planned" }, { value: "in_progress", label: "In progress" }, { value: "completed", label: "Done" }]} />
        )}
        {onSwap && !suggested && c.status === "planned" && c.term >= 0 && !c.placeholder && (
          <button onClick={onSwap} aria-label={`Can't get into ${c.code}? Find a replacement`} title="Can't get in? Find a replacement" className="print:hidden rounded p-0.5 opacity-0 hover:bg-ink/10 focus-visible:opacity-100 group-hover:opacity-60 group-hover:hover:opacity-100 [@media(hover:none)]:hidden">
            <LifeBuoy size={14} />
          </button>
        )}
        {onRemove && !suggested && (
          <button onClick={onRemove} aria-label={`Remove ${name}`} className="print:hidden -mr-1 rounded p-0.5 opacity-0 hover:bg-ink/10 focus-visible:opacity-100 group-hover:opacity-60 group-hover:hover:opacity-100 [@media(hover:none)]:hidden">
            <X size={14} />
          </button>
        )}
        {onOpen && !suggested && (
          <button onClick={onOpen} aria-label={`${name}: why it is here, move or remove`} title="Why is this here? Move or remove" className="print:hidden -mr-1 grid place-items-center rounded p-1 text-ink-2 hover:bg-ink/10 hover:text-ink">
            <Ellipsis size={16} />
          </button>
        )}
      </div>
      {c.placeholder ? null : <Link href={`/catalog/${encodeURIComponent(c.code)}`} className="block text-[13px] leading-snug text-ink-2 hover:text-ink hover:underline">{c.title}</Link>}
      {warnings.map((w, i) => w.kind === "requisite" || w.kind === "requisite_unknown" || w.kind === "requisite_overridden"
        ? <ReqWarning key={i} issue={w} term={c.term} slots={slots ?? []} onMove={onMoveCourse ?? (() => {})} onAddCourse={onAddCourse ?? (() => {})} onOverride={onOverride} onConfirmGrades={onConfirmGrades} candidates={candidates} />
        : <div key={i} role="note" className="mt-1.5 rounded border-l-4 border-unk bg-surface px-2 py-1 text-xs font-medium leading-snug text-ink-2">{w.message}</div>)}
    </article>
  );
}

/** Free-elective placeholders in one term, folded into a single line; open it to move or remove them one by one. */
function FreeGroup({ items, render }: { items: PlannedCourse[]; render: (c: PlannedCourse) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const cr = items.reduce((x, c) => x + c.credits, 0);
  return (
    <div className="border-t border-t-ink/15 first:border-t-0">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-1.5 border-l-[5px] px-3 py-2 text-left text-[13px] font-bold text-ink-2 hover:bg-tint" style={{ borderLeftColor: FREE_TAG.color }}>
        {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        <span>Free electives{items.length > 1 ? ` · ${items.length} slots` : ""}</span><span className="ml-auto tabular-nums">{cr} cr</span>
      </button>
      {open && <div className="border-t border-t-ink/15">{items.map(render)}</div>}
    </div>
  );
}

function TermColumn({ onBackup, term, label, credits, children, onAdd, wide, cap, extra, locked, empty, collapsible }: { onBackup?: () => void; term: number; label: string; credits: number; children: React.ReactNode; onAdd: () => void; wide?: boolean; cap?: number; extra?: boolean; locked?: boolean; empty?: boolean; collapsible?: boolean }) {
  const unit = short(useContext(UnitContext));
  const [open, setOpen] = useState(true);
  const folded = !!collapsible && !open;
  const { setNodeRef, isOver } = useDroppable({ id: `t:${term}`, disabled: locked });
  const heavy = term >= 0 && cap !== undefined && credits > cap;
  const pct = cap ? Math.min(100, Math.round((credits / cap) * 100)) : 0;
  if (wide && empty) {      // nothing here yet: a slim line instead of a full card
    return (
      <section ref={setNodeRef} aria-label={label} className={`flex items-center justify-between gap-3 rounded-lg border-2 border-dashed border-ink/40 px-3 py-2 @xl:col-span-2 @4xl:col-span-3 @6xl:col-span-4 ${isOver ? "shadow-[0_0_0_4px_var(--color-accent)]" : ""}`}>
        <h2 className="min-w-0 font-display text-base font-bold leading-snug text-ink-2">{label}</h2>
        {!locked && <button onClick={onAdd} aria-label={`Add course to ${label}`} className="print:hidden flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[13px] font-bold text-ink-2 hover:bg-tint hover:text-ink"><Plus size={14} aria-hidden />Add</button>}
      </section>
    );
  }
  return (
    <section ref={setNodeRef} aria-label={label} className={`flex min-w-0 flex-col overflow-hidden rounded-lg border-2 border-ink bg-surface transition-shadow ${isOver ? "shadow-[0_0_0_4px_var(--color-accent)]" : ""} ${extra ? "border-dashed" : ""} ${wide ? "@xl:col-span-2 @4xl:col-span-3 @6xl:col-span-4" : ""}`}>
      <header className={`px-3 pb-2 pt-2 text-white ${extra ? "bg-[#4a505c]" : "bg-deep"}`}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="min-w-0 font-display text-lg font-bold leading-snug">
            {collapsible ? (
              <button onClick={() => setOpen(!open)} aria-expanded={open} title="AP, placement and transfer credit" className="-ml-1 inline-flex items-center gap-1 rounded px-1 text-left hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">
                {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}{label}
              </button>
            ) : label}
          </h2>
          {onBackup && <button onClick={onBackup} title="Which classes need a backup if you don't get in" className="print:hidden shrink-0 rounded px-1.5 py-0.5 text-xs font-bold hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">Backups</button>}
          <span className={`shrink-0 text-xs font-bold uppercase tracking-wide tabular-nums ${heavy ? "text-[#ffc9bd]" : "opacity-85"}`}>{credits}{cap ? ` / ${cap}` : ""} {unit}{heavy ? " · heavy" : ""}</span>
        </div>
        {cap !== undefined && <div aria-hidden className="mt-1.5 h-1.5 rounded-sm bg-surface/25"><div className={`h-full rounded-sm ${heavy ? "bg-[#ff8a75]" : "bg-accent"}`} style={{ width: `${pct}%` }} /></div>}
      </header>
      {!empty && !folded && <div className={wide ? "grid sm:grid-cols-2 lg:grid-cols-4" : ""}>{children}</div>}
      {!locked && !folded && (
        <button onClick={onAdd} aria-label={`Add course to ${label}`} className="print:hidden flex items-center gap-1.5 border-t border-t-ink/15 bg-canvas px-3 py-2 text-left text-[13px] font-bold text-ink-2 hover:bg-tint hover:text-ink">
          <Plus size={14} aria-hidden />Add course
        </button>
      )}
    </section>
  );
}

/** Slim stand-in for the "credit before college" column while it is empty. Still a drop target: drag a course here to mark it earned before college. */
function ApChip({ onAdd, label }: { onAdd: () => void; label: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: "t:-1" });
  return (
    <button ref={setNodeRef} onClick={onAdd} title={`${label}: AP, placement, transfer. Click to add, or drop a course here.`}
      className={`print:hidden inline-flex items-center gap-1 rounded-md border-2 border-dashed px-2.5 py-1 text-[13px] font-bold hover:bg-tint hover:text-ink ${isOver ? "border-ink bg-tint text-ink" : "border-ink/40 text-ink-2"}`}><Plus size={13} aria-hidden />AP / transfer credit</button>
  );
}

function Legend({ tags, inline }: { tags: Tag[]; inline?: boolean }) {
  if (!tags.length) return null;
  return (
    <ul aria-label="What the colors mean" className={`flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-semibold text-ink-2 print:hidden ${inline ? "" : "mb-3"}`}>
      {tags.map((t) => <li key={t.label} className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-3.5 w-1.5 rounded-sm" style={{ background: t.color }} />{t.label}</li>)}
    </ul>
  );
}

export default function Board({ plan, slots, suggested, tagFor, issues, onMove, onRemove, onAdd, onStatus, onAddCourse, onOverride, onConfirmGrades, onSwap, onOpen, onBackup }: Props) {
  const { school } = useSchool();
  const before = beforeLabel(school);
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
    if (plan.courses.find((c) => c.code === code)?.term !== term) { onMove(code, term); setLive(`${code} moved to ${term < 0 ? before : slots.find((x) => x.ordinal === term)?.label ?? "another term"}`); }
  }
  const dragged = plan.courses.find((c) => c.code === active);
  const row = (c: PlannedCourse) => <CourseRow key={c.code} c={c} tag={c.placeholder ? FREE_TAG : tagFor(c.code)} warnings={issuesFor(c)} slots={slots} onMoveCourse={onMove} onAddCourse={onAddCourse} onOverride={onOverride} onConfirmGrades={onConfirmGrades} candidates={plan.courses.filter((x) => !x.placeholder && x.code !== c.code).map((x) => ({ code: x.code, title: x.title }))} suggested={suggested?.has(c.code)} onSwap={onSwap ? () => onSwap(c.code) : undefined} onOpen={onOpen ? () => onOpen(c.code) : undefined}
    onRemove={() => onRemove(c.code)} onStatus={(st) => onStatus(c.code, st)} />;
  // real courses first, then the free-elective slots folded into one line
  const render = (t: number) => {
    const all = by(t), free = all.filter((c) => c.placeholder && !suggested?.has(c.code));
    return <>{all.filter((c) => !free.includes(c)).map(row)}{free.length > 0 && <FreeGroup items={free} render={row} />}</>;
  };
  const sum = (t: number) => by(t).reduce((x, c) => x + c.credits, 0);
  const shown = slots.filter((sl) => !sl.optional || plan.showSummers || by(sl.ordinal).length > 0);
  // academic years: a new year starts when a term name repeats (fall, spring, [summer], fall, ...)
  const years: Slot[][] = [];
  for (const sl of shown) { const last = years[years.length - 1]; if (last && !last.some((x) => x.name === sl.name)) last.push(sl); else years.push([sl]); }
  const legend: Tag[] = [];
  for (const c of plan.courses) { const t = c.placeholder ? FREE_TAG : tagFor(c.code); if (!legend.some((l) => l.label === t.label)) legend.push(t); }

  return (
    <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setActive(String(e.active.id))} onDragEnd={end} onDragCancel={() => setActive(null)}>
      <div className="@container">
      <div className="sr-only" aria-live="polite">{live}</div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <Legend tags={legend} inline />
        {by(-1).length === 0 && !locked && <ApChip label={before} onAdd={() => onAdd(-1)} />}
      </div>
      {by(-1).length > 0 && <div className="mb-3.5"><TermColumn term={-1} wide empty={false} label={before} collapsible credits={sum(-1)} locked={locked} onAdd={() => onAdd(-1)}>{render(-1)}</TermColumn></div>}
      {/* one block per academic year (fall + spring, plus a summer when shown) so a row never reads fall / spring / fall */}
      <div className={`grid items-start gap-x-6 gap-y-3.5 ${years.every((y) => y.length <= 2) ? "@6xl:grid-cols-2" : ""}`}>
        {years.map((yr, yi) => (
          <div key={yi} className="grid grid-cols-1 items-start gap-3.5 @xl:[grid-template-columns:repeat(var(--a),minmax(0,1fr))] @3xl:[grid-template-columns:repeat(var(--b),minmax(0,1fr))]" style={{ "--a": Math.min(yr.length, 2), "--b": yr.length } as React.CSSProperties}>
            {yr.map((sl) => (
              <TermColumn key={sl.ordinal} empty={by(sl.ordinal).length === 0 && loadIssues(sl.ordinal).length === 0} term={sl.ordinal} label={sl.label} credits={sum(sl.ordinal)} cap={sl.credit_max} extra={sl.optional} locked={locked} onAdd={() => onAdd(sl.ordinal)} onBackup={onBackup && !locked && by(sl.ordinal).some((c) => c.status === "planned" && !c.placeholder) ? () => onBackup(sl.ordinal) : undefined}>
                {render(sl.ordinal)}
                {loadIssues(sl.ordinal).map((i, k) => <p key={k} className="border-t border-t-ink/15 px-3 py-1.5 text-xs text-warn-ink">{i.message}</p>)}
              </TermColumn>
            ))}
          </div>
        ))}
      </div>
      </div>
      <DragOverlay>{dragged ? <CourseRow c={dragged} tag={dragged.placeholder ? FREE_TAG : tagFor(dragged.code)} warnings={[]} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
