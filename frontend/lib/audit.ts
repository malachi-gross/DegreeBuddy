import type { Audit, NodeResult, PoolFilter, PoolRequest } from "./types";

export interface Tally { done: number; inprog: number; planned: number; missing: number; unknown: number }
const zero = (): Tally => ({ done: 0, inprog: 0, planned: 0, missing: 0, unknown: 0 });
const add = (a: Tally, b: Tally) => { (Object.keys(a) as (keyof Tally)[]).forEach((k) => { a[k] += b[k]; }); return a; };
export const total = (t: Tally) => t.done + t.inprog + t.planned + t.missing + t.unknown;

/** Credit-weighted breakdown of a result tree. Choice groups (any_of / n_of) count as one unit using the group's own progress. */
export function tally(n: NodeResult): Tally {
  const t = zero();
  if (n.status === "not_applicable") return t;
  if (n.type === "all_of" || (n.children?.length && n.type !== "any_of" && n.type !== "n_of")) {
    (n.children ?? []).forEach((c) => add(t, tally(c)));
    return t;
  }
  const w = n.weight, e = Math.min(n.earned, w);
  if (w <= 0) return t;
  if (n.status === "unknown") { t.unknown += w; return t; }      // something here needs a person to confirm it: never counted as done or planned
  if (e > 0) {
    if (n.basis === "completed") t.done += e; else if (n.basis === "in_progress") t.inprog += e; else t.planned += e;
  }
  const rest = w - e;
  if (rest > 0) t.missing += rest;
  return t;
}
export function tallyAudit(a: Audit | { sections: NodeResult[] }): Tally {
  return a.sections.reduce((acc, s) => add(acc, tally(s)), zero());
}

/** The headline number: done, in progress or planned. "100%" is a promise, so it is held at 99 while something is left to confirm or fewer credits count than the catalog asks for. */
export function headline(a: Audit): number {
  const t = tallyAudit(a), all = total(t);
  const p = all ? Math.floor((100 * (t.done + t.inprog + t.planned)) / all + 1e-6) : 0;
  return a.to_confirm?.length || a.credits_short || t.unknown > 0 ? Math.min(p, 99) : p;
}

/** Why a nearly finished audit does not say 100%, or null while there are still courses to add. */
export function holdback(a: Audit, unit = "credits"): string | null {
  if (tallyAudit(a).missing > 0.01) return null;
  const parts: string[] = [];
  if (a.to_confirm?.length) parts.push(`${a.to_confirm.length === 1 ? "one part needs" : `${a.to_confirm.length} parts need`} you or an advisor to confirm: ${a.to_confirm.join(", ")}`);
  if (a.credits_short) parts.push(`the catalog asks for ${a.credits_required} ${unit} and ${a.credits_counted} count so far`);
  return parts.length ? `Not 100% yet: ${parts.join("; ")}.` : null;
}

export interface Reason { slug: string; program: string; section: string; requirement: string; url?: string; confirm?: string }
/** Every requirement a course counts toward, down to the line in the catalog it answers. */
export function reasonsFor(audits: Audit[], code: string, names: Record<string, string>, urls: Record<string, string | undefined>): Reason[] {
  const out: Reason[] = [];
  for (const a of audits) for (const s of a.sections) {
    const walk = (n: NodeResult) => {
      if (!n.codes.includes(code) || n.status === "not_applicable") return;
      const kids = (n.children ?? []).filter((k) => k.codes.includes(code));
      if (kids.length) { kids.forEach(walk); return; }
      const requirement = clean(n.label ?? (n.text === code ? s.name : n.text)) || s.name;
      const unsure = (n.needs.confirm as string[] | undefined)?.includes(code);
      if (!out.some((r) => r.slug === a.slug && r.section === s.name && r.requirement === requirement)) out.push({ slug: a.slug, program: names[a.slug] ?? a.slug, section: s.name, requirement, url: urls[a.slug], confirm: unsure ? n.notes.find((x) => x.startsWith("confirm that"))?.replace(/^.*? counts here: /, "") ?? "we cannot check it" : undefined });
    };
    walk(s);
  }
  return out;
}

/** What to search for when the student wants to fill this requirement. */
export function poolFor(n: NodeResult, title: string): PoolRequest | null {
  const pool = (n.needs.pool as PoolFilter[] | undefined) ?? [];
  const exclude = (n.needs.exclude as PoolFilter[] | undefined) ?? [];
  if (n.type === "course") { const codes = (n.needs.codes as string[] | undefined) ?? [n.text]; return codes.length ? { include: [{ codes, by_approval: false, any_course: false }], exclude: [], title } : null; }
  if (n.type === "select") return pool.length ? { include: pool, exclude, title } : null;
  if (n.type === "any_of" || n.type === "n_of") {
    const parts = (n.children ?? []).filter((c) => c.status !== "not_applicable").map((c) => poolFor(c, title));
    if (parts.some((p) => !p || p.exclude.length)) return null;
    return { include: parts.flatMap((p) => p!.include), exclude: [], title };
  }
  return null;
}

export interface Step { text: string; pool: PoolRequest | null; where: string }

/** Catalog attribute ids like "unc.gen_ed:FY-SEMINAR" -> "FY-SEMINAR". */
export const clean = (s: string) => s.replace(/\b[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*:(\*|)/g, "").replace(/\bany of\b/g, "any of");

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
function stepText(n: NodeResult): string {
  if (n.type === "course") return `Take ${n.text}${n.needs.min_grade ? ` (grade ${n.needs.min_grade} or better)` : ""}`;
  if (n.type === "select") {
    const where = clean(n.text.replace(/^.*? from /, ""));
    const sc = Number(n.needs.short_courses ?? 0), cr = Number(n.needs.short_credits ?? 0);
    const sub = (n.needs.unmet_sub_limits as unknown[] | undefined)?.length ? " (some must meet extra limits listed in the requirement map)" : "";
    return (sc > 0 ? `Take ${plural(sc, "more course")}` : cr > 0 ? `Take ${cr} more credits` : "Finish this requirement") + ` from ${where}${sub}`;
  }
  const opts = (n.children ?? []).filter((c) => c.status !== "not_applicable").map((c) => c.text).filter(Boolean);
  const head = n.type === "n_of" ? `Choose ${n.needs.n ?? ""} of` : "Choose one of";
  return `${head}: ${opts.slice(0, 5).join(", ")}${opts.length > 5 ? ", …" : ""}`;
}

export function nextSteps(a: Audit, limit = 99): Step[] {
  const out: Step[] = [];
  const walk = (n: NodeResult, where: string) => {
    if (out.length >= limit || n.status === "satisfied" || n.status === "not_applicable" || n.status === "unknown") return;
    const kids = n.children ?? [];
    if (n.type === "course" || n.type === "select" || n.type === "any_of" || n.type === "n_of" || !kids.length) {
      if (n.type === "condition") return;
      const title = n.type === "course" ? n.text : n.label ?? where;
      out.push({ text: stepText(n), pool: poolFor(n, title), where });
      return;
    }
    kids.forEach((k) => walk(k, n.label ?? where));
  };
  a.sections.forEach((s) => walk(s, s.name));
  return out;
}

/** Things only a person can confirm: unevaluable conditions, unknown requirement nodes, unchecked program rules. */
export function toConfirm(a: Audit): string[] {
  const out: string[] = [...a.notes];
  const walk = (n: NodeResult) => {
    if (n.status === "unknown" && !(n.children?.length)) out.push(n.type === "condition" ? n.text : `Could not check: ${n.text || n.label || "a requirement"}${n.notes.length ? ` (${n.notes[0]})` : ""}`);
    (n.children ?? []).forEach(walk);
  };
  a.sections.forEach(walk);
  a.constraints.filter((c) => c.status === "unknown" && c.kind !== "other").forEach((c) => out.push(c.text));
  return Array.from(new Set(out));
}
