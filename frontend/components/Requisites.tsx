"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Clock, HelpCircle, Lock, UserCheck } from "lucide-react";
import { useSchool } from "@/app/providers";
import { api } from "@/lib/api";
import type { ReqNode } from "@/lib/types";

/** Where a required course stands in the student's plan (only when there is a plan to compare with). */
export type ReqState = "met" | "planned_earlier" | "not_in_plan" | "same_term" | "later" | "grade_low" | "grade_unknown" | "not_in_catalog";
export interface RNode { type: string; code?: string; text?: string; kind?: string; n?: number; min_grade?: string | null; timing?: string; children?: RNode[]; state?: ReqState }

const STATE_LABEL: Record<ReqState, string> = {
  met: "Done", planned_earlier: "Planned earlier", not_in_plan: "Not in your plan", same_term: "Same term, needs to be earlier",
  later: "Planned too late", grade_low: "Grade too low", grade_unknown: "In your plan, add your grade", not_in_catalog: "Not in the current catalog",
};
const STATE_BAD: ReqState[] = ["not_in_plan", "same_term", "later", "grade_low"];

export const unitWord = (n: number, label = "credits") => label === "units" ? `${n} ${n === 1 ? "unit" : "units"}` : `${n} ${label === "credits" && n === 1 ? "credit" : label}`;

function Chip({ code, minGrade, timing, state }: { code: string; minGrade?: string | null; timing?: string; state?: ReqState }) {
  const { school, edition } = useSchool();
  const q = useQuery({ queryKey: ["course", edition, code], queryFn: () => api.course(edition!, code), enabled: edition != null, retry: false, staleTime: 5 * 60_000 });
  const missing = q.isError || state === "not_in_catalog";
  const unit = school?.calendar?.unit_label ?? "credits";
  const bad = state && STATE_BAD.includes(state);
  const tone = state === "met" || state === "planned_earlier" ? "border-ok" : bad ? "border-bad bg-bad-tint" : "border-ink/25";
  const labels = [
    minGrade ? `grade ${minGrade} or better` : null,
    timing === "concurrent_ok" ? "same term is OK" : timing === "concurrent_only" ? "take it in the same term" : null,
  ].filter(Boolean);
  const inner = (
    <>
      <span className="flex items-baseline gap-2"><span className="font-bold">{code}</span>
        {!missing && q.data && <span className="ml-auto whitespace-nowrap text-xs font-semibold text-ink-2">{unitWord(q.data.credits[0], unit)}</span>}</span>
      <span className="block text-[13px] leading-snug text-ink-2">{missing ? "not in the current catalog" : q.data?.title ?? " "}</span>
      {(labels.length > 0 || state) && (
        <span className="mt-1 flex flex-wrap gap-1">
          {labels.map((l) => <span key={l as string} className="rounded bg-canvas px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">{l}</span>)}
          {state && state !== "not_in_plan" && state !== "not_in_catalog" && (
            <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold ${bad ? "bg-bad-bg text-warn-ink" : "bg-gen text-ink"}`}>
              {bad ? <AlertTriangle size={11} aria-hidden /> : <Check size={11} aria-hidden />}{STATE_LABEL[state]}
            </span>
          )}
          {state === "not_in_plan" && <span className="inline-flex items-center gap-1 rounded bg-bad-bg px-1.5 py-0.5 text-[11px] font-bold text-warn-ink"><AlertTriangle size={11} aria-hidden />{STATE_LABEL[state]}</span>}
        </span>
      )}
    </>
  );
  const cls = `block min-w-0 rounded-lg border-2 bg-surface px-3 py-2 text-sm ${tone}`;
  return missing ? <div className={`${cls} opacity-80`}>{inner}</div>
    : <Link href={`/catalog/${encodeURIComponent(code)}`} className={`${cls} hover:bg-tint`}>{inner}</Link>;
}

function Note({ n }: { n: RNode }) {
  const kind = n.type === "select" ? "pool" : n.kind ?? "other";
  const Icon = kind === "permission" || kind === "approval" ? UserCheck : kind === "standing" ? Clock : kind === "pool" ? HelpCircle : Lock;
  const cannot = n.type === "condition";
  return (
    <div className="flex items-start gap-2 rounded-lg border-2 border-dashed border-ink/30 px-3 py-2 text-sm">
      <Icon size={16} className="mt-0.5 shrink-0 text-ink-2" aria-hidden />
      <div className="min-w-0"><span className="font-semibold">{n.text || (n.type === "select" ? "A course from a list (see catalog wording)" : "Another condition")}</span>
        {cannot && <span className="block text-xs text-ink-2">DegreeBuddy can&apos;t check this one. Confirm it yourself.</span>}</div>
    </div>
  );
}

function Items({ nodes, sep }: { nodes: RNode[]; sep?: string }) {
  return (
    <ul className="space-y-1.5">
      {nodes.map((c, i) => (
        <li key={i}>
          {i > 0 && sep && <p aria-hidden className="mb-1.5 ml-3 text-xs font-bold uppercase tracking-wide text-ink-2">{sep}</p>}
          <Block n={c} nested />
        </li>
      ))}
    </ul>
  );
}

function Block({ n, nested }: { n: RNode; nested?: boolean }) {
  if (n.type === "course") return <Chip code={n.code!} minGrade={n.min_grade} timing={n.timing} state={n.state} />;
  if (n.type === "condition" || n.type === "select") return <Note n={n} />;
  const kids = n.children ?? [];
  if (kids.length === 1) return <Block n={kids[0]} nested={nested} />;
  const any = n.type === "any_of", nOf = n.type === "n_of";
  const head = any ? "Pick one" : nOf ? `Pick ${n.n} of these` : "You need all of these";
  return (
    <div className={nested ? "rounded-xl border-2 border-ink/15 bg-canvas p-2.5" : ""}>
      <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-ink-2">{head}</p>
      <Items nodes={kids} sep={any ? "or" : undefined} />
    </div>
  );
}

/** The requisite rule as a block of course chips. `root` is the catalog's rule; the board passes a plan-aware tree (see `fromResult`). */
export default function Requisites({ root }: { root: ReqNode | RNode }) {
  const n = root as RNode;
  const top = n.type === "course" || n.type === "condition" || n.type === "select";
  return <div>{top && <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-ink-2">You need</p>}<Block n={n} /></div>;
}

/** Turn an engine result tree (from a plan check) into the same block, marking where each course stands. */
interface Res { type: string; status?: string; text?: string; basis?: string | null; needs?: { codes?: string[]; min_grade?: string | null; timing?: string; kind?: string }; children?: Res[] }
interface Why { missing?: { options: { kind: string; code?: string; why?: ReqState }[] }[] }
export function fromResult(r: Res, why?: Why): RNode {
  const reasons = new Map<string, ReqState>();
  (why?.missing ?? []).forEach((m) => m.options.forEach((o) => { if (o.kind === "course" && o.code && o.why) reasons.set(o.code, o.why); }));
  const walk = (x: Res): RNode => {
    if (x.type === "course") {
      const code = x.needs?.codes?.[0] ?? x.text ?? "";
      const state: ReqState = x.status === "satisfied" ? (x.basis === "planned" ? "planned_earlier" : "met") : x.status === "unknown" && x.basis ? "grade_unknown" : reasons.get(code) ?? "not_in_plan";
      return { type: "course", code, min_grade: x.needs?.min_grade, timing: x.needs?.timing, state };
    }
    if (x.type === "condition") return { type: "condition", kind: x.needs?.kind, text: x.text };
    if (x.type === "select") return { type: "select", text: x.text };
    return { type: x.type, n: (x.needs as { n?: number } | undefined)?.n, children: (x.children ?? []).filter((c) => (c.status as string) !== "not_applicable").map(walk) };
  };
  return walk(r);
}
