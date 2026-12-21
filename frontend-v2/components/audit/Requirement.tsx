"use client";
import { Button } from "../ui";
import { Check, CircleDashed, CircleHelp, Clock, Search } from "lucide-react";
import type { ReactNode } from "react";
import { clean, poolFor } from "@/lib/audit";
import type { NodeResult, PoolRequest, Status } from "@/lib/types";

type Fill = (p: PoolRequest) => void;

function chipLook(n: NodeResult): { cls: string; icon: ReactNode; sr: string } {
  const planned = n.basis === "planned";
  if (n.status === "satisfied" || (n.status === "partial" && n.basis)) {
    if (n.basis === "completed") return { cls: "bg-gen border-transparent", icon: <Check size={14} />, sr: "done" };
    if (n.basis === "in_progress") return { cls: "bg-prog-1 border-transparent", icon: <Clock size={14} />, sr: "in progress" };
    if (planned) return { cls: "border-dashed border-ok bg-surface", icon: <Clock size={14} />, sr: "planned" };
  }
  if (n.status === "unknown") return { cls: "bg-prog-3 border-transparent", icon: <CircleHelp size={14} />, sr: "needs a look" };
  return { cls: "border-dashed border-ink/40 bg-surface", icon: <CircleDashed size={14} />, sr: "still to do" };
}

function Chip({ n, onFill, title }: { n: NodeResult; onFill: Fill; title: string }) {
  const look = chipLook(n);
  const pool = n.status === "satisfied" ? null : poolFor(n, title);
  const body = (
    <>
      <span aria-hidden>{look.icon}</span>
      <span className="font-semibold">{n.text}</span>
      <span className="sr-only">({look.sr})</span>
      {n.needs.min_grade ? <span className="text-xs text-ink-2">{String(n.needs.min_grade)}+</span> : null}
      {pool && <Search size={13} aria-hidden className="opacity-50" />}
    </>
  );
  const base = `inline-flex items-center gap-1.5 rounded-md border-2 px-3 py-1 text-sm ${look.cls}`;
  return pool ? <button onClick={() => onFill(pool)} aria-label={`Find a course for ${n.text}`} className={`${base} hover:bg-canvas`}>{body}</button> : <span className={base}>{body}</span>;
}

function Pool({ n, onFill, title }: { n: NodeResult; onFill: Fill; title: string }) {
  const done = n.status === "satisfied";
  const pool = done ? null : poolFor(n, title);
  const sc = n.needs.have_courses as number | undefined;
  return (
    <div className={`rounded-lg border-2 px-3.5 py-2.5 text-sm ${done ? "border-ok/50 bg-gen/60" : n.status === "unknown" ? "border-unk/40 bg-prog-3/60" : "border-ink/15 bg-canvas"}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="leading-snug">{clean(n.text)}</span>
        {pool && <Button variant="secondary" size="sm" onClick={() => onFill(pool)} className="shrink-0"><Search size={12} className="mr-1 inline" aria-hidden />Find courses</Button>}
      </div>
      {n.codes.length > 0 && <p className="mt-1 text-xs text-ink-2">{n.basis === "planned" ? "Planned" : n.basis === "in_progress" ? "In progress" : "Counted"}: {n.codes.join(", ")}{sc !== undefined && !done ? ` (${sc} so far)` : ""}</p>}
      {n.notes.map((x, i) => <p key={i} className="mt-1 text-xs text-ink-2">{x}</p>)}
    </div>
  );
}

const STATUS_WORD: Record<Status, string> = { satisfied: "complete", partial: "partly done", unsatisfied: "not started", unknown: "needs a look", not_applicable: "" };

export function Requirement({ n, onFill, title }: { n: NodeResult; onFill: Fill; title: string }): ReactNode {
  if (n.status === "not_applicable") return null;
  const kids = (n.children ?? []).filter((c) => c.status !== "not_applicable");
  if (n.type === "course") return <Chip n={n} onFill={onFill} title={n.text} />;
  if (n.type === "select") return <Pool n={n} onFill={onFill} title={n.label ?? title} />;
  if (n.type === "condition") return <div className="rounded-lg border-2 border-unk/40 bg-prog-3/60 px-3.5 py-2.5 text-sm"><CircleHelp size={14} className="mr-1.5 inline" aria-hidden />{n.text}<span className="block text-xs text-ink-2">Only you or an advisor can confirm this.</span></div>;
  const choice = n.type === "any_of" || n.type === "n_of";
  if (choice) {
    const allCourses = kids.every((k) => k.type === "course");
    const head = n.label ? `${n.label} · ` : "";
    const need = /^(one|choose|at least)/i.test(n.label ?? "") ? "" : n.type === "n_of" ? `Choose ${n.needs.n ?? ""}` : "Choose one";
    return (
      <div className="rounded-lg border-2 border-ink/15 px-3.5 py-2.5">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2">{head}{need}{need ? " " : ""}<span className="font-normal normal-case">{need || head ? "· " : ""}{STATUS_WORD[n.status]}</span></p>
        <div className={allCourses ? "flex flex-wrap gap-2" : "space-y-2"}>
          {kids.map((k, i) => <Requirement key={i} n={k} onFill={onFill} title={n.label ?? title} />)}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {n.label && n.label !== title && <p className="text-sm font-semibold">{n.label}</p>}
      <div className={kids.every((k) => k.type === "course") ? "flex flex-wrap gap-2" : "space-y-2"}>
        {kids.map((k, i) => <Requirement key={i} n={k} onFill={onFill} title={n.label ?? title} />)}
      </div>
    </div>
  );
}
