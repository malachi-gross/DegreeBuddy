import { ApiError } from "./api";
import { cohortOf, toStudent, type Plan, type PlannedCourse } from "./plan";
import type { StudentIn } from "./types";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ---------------------------------------------------------------- cards (what the server streams)
export interface Op {
  op: "add" | "move" | "remove" | "set_status" | "track" | "untrack";
  code?: string; title?: string; credits?: number; term?: number; from_term?: number;
  status?: PlannedCourse["status"]; from_status?: PlannedCourse["status"];
  program?: string; program_name?: string;
}
export interface PlanChangeCard {
  type: "plan_change"; id: string; title: string; reason: string; ops: Op[]; terms: Record<string, string>;
  progress: { slug: string; name: string; before: number; after: number }[];
  issues: { severity: "error" | "warning" | "info"; message: string }[]; resolved: number;
}
export interface CourseItem { code: string; title: string; credits: number; why: string; counts_for: string[]; term: number | null; term_label: string; ready: boolean | null; needs: string[]; in_plan: string | null }
export interface CourseListCard { type: "courses"; title: string; term: number | null; term_label: string; items: CourseItem[] }
export interface ProgressCard {
  type: "progress";
  items: { slug: string; name: string; percent: number | null; status: string; credits: { done: number; inprog: number; planned: number; missing: number; unknown: number }; next: string[] }[];
}
export interface TermCard { type: "term"; term: number; label: string; credits: number; cap: number | null; courses: { code: string; title: string; credits: number; status: string }[] }
export interface RepliesCard { type: "replies"; replies: string[] }
export type Card = PlanChangeCard | CourseListCard | ProgressCard | TermCard | RepliesCard;

export type Part = { kind: "text"; text: string } | { kind: "card"; card: Card; state?: "applied" | "dismissed" | "undone" };
export interface Msg { id: string; role: "user" | "assistant"; parts: Part[]; error?: string; streaming?: boolean }

export type BuddyEvent =
  | { type: "status"; text: string; tool?: string }
  | { type: "text"; text: string }
  | { type: "card"; card: Card }
  | { type: "error"; message: string }
  | { type: "done"; usage?: Record<string, number> };

export interface PlanState { edition_id: number; student: StudentIn; show_summers: boolean }
export const toState = (plan: Plan, edition: number): PlanState => ({ edition_id: edition, student: toStudent(plan), show_summers: plan.showSummers });

const post = (path: string, body: unknown, signal?: AbortSignal) =>
  fetch(`${BASE}${path}`, { method: "POST", credentials: "include", signal, headers: { "Content-Type": "application/json", "X-DegreeBuddy-CSRF": "1" }, body: JSON.stringify(body) });

/** The plan as the server should see it while a turn is running (best effort: a failed update is ignored). */
export const pushState = (turnId: string, state: PlanState) => { post(`/advisor/turn/${turnId}/state`, state).catch(() => {}); };

/** Run one turn and hand each server-sent event to `onEvent` as it arrives. Resolves when the stream ends. */
export async function streamTurn(body: { messages: { role: "user" | "assistant"; content: string }[]; state: PlanState; turn_id: string; changes: string }, onEvent: (e: BuddyEvent) => void, signal: AbortSignal) {
  const res = await post("/advisor/stream", body, signal);
  if (!res.ok || !res.body) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = typeof j.detail === "string" ? j.detail : "That request was not accepted."; } catch { /* keep statusText */ }
    throw new ApiError(res.status, msg);
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      if (block.startsWith("data: ")) { try { onEvent(JSON.parse(block.slice(6)) as BuddyEvent); } catch { /* skip a malformed event */ } }
    }
  }
}

// ---------------------------------------------------------------- history sent back to the model
/** One line per card, so the model remembers what it showed and what the student did with it. */
function cardNote(p: Extract<Part, { kind: "card" }>): string {
  const c = p.card;
  if (c.type === "plan_change") return `[proposal "${c.title}": ${p.state ?? "not applied yet"}]`;
  if (c.type === "courses") return `[showed course cards: ${c.items.map((i) => i.code).join(", ")}]`;
  if (c.type === "progress") return `[showed progress for ${c.items.map((i) => i.name).join(", ")}]`;
  if (c.type === "term") return `[showed ${c.label}]`;
  return "";
}
export function toHistory(msgs: Msg[]): { role: "user" | "assistant"; content: string }[] {
  return msgs.map((m) => ({
    role: m.role,
    content: m.parts.map((p) => (p.kind === "text" ? p.text : cardNote(p))).filter(Boolean).join("\n").trim().slice(-3900),
  })).filter((m) => m.content).slice(-12);
}

// ---------------------------------------------------------------- applying a proposal
/** The plan after the card's ops. Mirrors the server's simulation so what the card promised is what happens. */
export function applyOps(plan: Plan, ops: Op[]): { courses: PlannedCourse[]; programs: string[] } {
  let courses = plan.courses.slice();
  const programs = plan.programs.slice();
  for (const o of ops) {
    if (o.op === "track" && o.program && !programs.includes(o.program)) programs.push(o.program);
    else if (o.op === "untrack" && o.program) { const i = programs.indexOf(o.program); if (i >= 0) programs.splice(i, 1); }
    else if (o.op === "add" && o.code && !courses.some((c) => c.code === o.code)) {
      courses.push({ code: o.code, title: o.title ?? "", credits: o.credits ?? 3, term: o.term ?? 0, status: o.status ?? "planned", source: "resident" });
    } else if (o.op === "remove" && o.code) courses = courses.filter((c) => c.code !== o.code);
    else if (o.op === "move" && o.code && o.term !== undefined) courses = courses.map((c) => (c.code === o.code ? { ...c, term: o.term!, status: c.status === "completed" ? "planned" : c.status } : c));
    else if (o.op === "set_status" && o.code && o.status) courses = courses.map((c) => (c.code === o.code ? { ...c, status: o.status! } : c));
  }
  return { courses, programs };
}

/** Programs whose tracking differs between two plans (each needs one toggle to get from `a` to `b`). */
export const programToggles = (a: string[], b: string[]) => [...a.filter((s) => !b.includes(s)), ...b.filter((s) => !a.includes(s))];

// ---------------------------------------------------------------- "since your last message"
/** A one-paragraph description of what the student changed on the page, so Buddy reacts to edits made while the panel is open. */
export function describeChanges(prev: Plan, next: Plan, label: (term: number) => string, names: Record<string, string> = {}): string {
  const pm = new Map(prev.courses.map((c) => [c.code, c])), nm = new Map(next.courses.map((c) => [c.code, c]));
  const out: string[] = [];
  next.courses.forEach((c) => { if (!pm.has(c.code) && !c.placeholder) out.push(`added ${c.code} to ${label(c.term)}`); });
  prev.courses.forEach((c) => { if (!nm.has(c.code) && !c.placeholder) out.push(`removed ${c.code}`); });
  next.courses.forEach((c) => {
    const p = pm.get(c.code);
    if (!p || c.placeholder) return;
    if (p.term !== c.term) out.push(`moved ${c.code} from ${label(p.term)} to ${label(c.term)}`);
    if (p.status !== c.status) out.push(`marked ${c.code} ${c.status.replace("_", " ")}`);
  });
  next.programs.filter((s) => !prev.programs.includes(s)).forEach((s) => out.push(`started tracking ${names[s] ?? s}`));
  prev.programs.filter((s) => !next.programs.includes(s)).forEach((s) => out.push(`stopped tracking ${names[s] ?? s}`));
  if (cohortOf(prev.entry) !== cohortOf(next.entry)) out.push(`changed the start term to ${next.entry.season} ${next.entry.year}`);
  const text = out.join("; ");
  return text.length > 780 ? text.slice(0, 760) + "; and more" : text;
}

export const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "").slice(0, 16) : Math.random().toString(36).slice(2, 18));
