"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import "./migrate";
import { api, ApiError } from "./api";
import { useMe } from "./auth";
import type { WaitOption, CourseOverride, EnrollmentIn, PlanData, PlanMeta, Slot, StudentIn } from "./types";

export interface PlannedCourse {
  code: string; title: string; credits: number;
  term: number;                                   // ordinal from the entry term; -1 = credit earned before college (AP / placement / transfer)
  status: "completed" | "in_progress" | "planned";
  source: "resident" | "by_exam" | "transfer" | "ap";
  placeholder?: boolean;                          // "free elective": credits only, not a catalog course
  grade_floor?: string;                           // the student confirmed they earned at least this grade (used when no grade is entered)
  override?: CourseOverride;                      // the student's own claim about this course's requisite warnings
}
export interface Entry { year: number; season: string }
export interface Plan {
  school: string;
  entry: Entry;                                   // first term, e.g. { year: 2026, season: "fall" }
  programs: string[];                             // program slugs the student is tracking
  courses: PlannedCourse[];
  showSummers: boolean;
}

export const cohortOf = (e: Entry) => `${e.year}-${e.season}`;
export const REGULAR_TERMS = 8;

const KEY = "degreebuddy.plan.v2";
/** The fall of the current school year: most visitors are enrolled already. From May on it is the coming fall, when new students plan at orientation. */
const thisSchoolYear = (): Entry => { const d = new Date(); return { year: d.getMonth() >= 4 ? d.getFullYear() : d.getFullYear() - 1, season: "fall" }; };
/** Start years to offer: far enough back for a fifth or sixth year, and the next two for students still in high school. */
export const entryYears = (picked: number) => [...new Set([picked, ...Array.from({ length: 9 }, (_, i) => new Date().getFullYear() - 6 + i)])].sort((a, b) => a - b);
export const fresh = (school: string): Plan => ({ school, entry: thisSchoolYear(), programs: [], courses: [], showSummers: false });

/** Everything the server needs. Placeholders are not catalog courses, so they travel only as a credit total. */
export function toStudent(plan: Plan): StudentIn {
  const real = plan.courses.filter((c) => !c.placeholder);
  return {
    enrollments: real.map((c): EnrollmentIn => ({ code: c.code, term: c.term, status: c.status, source: c.source, ...(c.override ? { override: c.override } : {}), ...(c.grade_floor ? { grade_floor: c.grade_floor } : {}) })),
    profile: { cohort: cohortOf(plan.entry), programs: plan.programs },
    unassigned_credits: plan.courses.filter((c) => c.placeholder && c.term >= 0).reduce((s, c) => s + c.credits, 0),
  };
}

/** The plan after "take it later": the course and everything that has to follow it, in their new terms. Free-elective placeholders are not known to
 *  the server, so when the moves push a term over its limit, whole elective blocks go to the terms that lost a course. */
export function applyWait(courses: PlannedCourse[], wait: WaitOption, slots: Slot[], electiveCredits = 3): PlannedCourse[] {
  const to = new Map([wait, ...wait.moves].map((m) => [m.code, m]));
  const out = courses.map((c) => { const m = to.get(c.code); return m && !c.placeholder && c.status === "planned" && c.term === m.from_term ? { ...c, term: m.to_term } : c; });
  const load = (list: PlannedCourse[], t: number) => list.reduce((s, c) => s + (c.term === t ? c.credits : 0), 0);
  const max = (t: number) => slots.find((s) => s.ordinal === t)?.credit_max ?? Infinity;
  const touched = [...new Set([...to.values()].flatMap((m) => [m.from_term, m.to_term]))].sort((a, b) => a - b);
  for (const t of touched) {
    for (const u of touched) {
      const card = out.find((c) => c.placeholder && c.term === t);
      const over = load(out, t) - max(t), room = Math.min(max(u) - load(out, u), load(courses, u) - load(out, u));     // never fill a term beyond what it held before
      if (!card || over <= 0 || u === t || card.credits % electiveCredits) continue;
      const blocks = Math.min(Math.ceil(over / electiveCredits), Math.floor(room / electiveCredits), Math.floor(card.credits / electiveCredits));
      if (blocks <= 0) continue;
      const shift = blocks * electiveCredits, there = out.find((c) => c.placeholder && c.term === u);
      const make = (term: number, credits: number): PlannedCourse => ({ ...card, code: `FREE-ELECTIVE-T${term}`, term, credits, title: `Free electives (${credits / electiveCredits} × ${electiveCredits} cr)` });
      out.splice(out.indexOf(card), 1, ...(card.credits > shift ? [make(t, card.credits - shift)] : []));
      if (there) out.splice(out.indexOf(there), 1, make(u, there.credits + shift)); else out.push(make(u, shift));
    }
  }
  return out;
}

/** Slots to draw: through the REGULAR_TERMS-th regular term, or further if a course sits later. */
export function visibleSlots(slots: Slot[], courses: PlannedCourse[]): Slot[] {
  let seen = 0, last = 0;
  slots.forEach((s, i) => { if (!s.optional && seen < REGULAR_TERMS) { seen++; last = i; } });
  const lastCourse = courses.reduce((m, c) => Math.max(m, c.term), 0);
  return slots.slice(0, Math.max(last, lastCourse) + 1);
}

/** What the server stores: the plan minus the school (the account already has one). */
export const PLAN_FORMAT = 2;   // keep in step with api/plan_data.py CURRENT_VERSION
export const toData = (p: Plan): PlanData => ({
  v: PLAN_FORMAT, entry: p.entry, programs: p.programs, showSummers: p.showSummers,
  courses: p.courses.map((c) => ({ code: c.code, title: c.title, credits: c.credits, term: c.term, status: c.status, source: c.source, ...(c.placeholder ? { placeholder: true } : {}), ...(c.override ? { override: c.override } : {}), ...(c.grade_floor ? { grade_floor: c.grade_floor } : {}) })),
});
const fromData = (school: string, d: PlanData): Plan => ({ school, entry: d.entry, programs: d.programs, showSummers: d.showSummers, courses: d.courses });
const hasContent = (p: Plan | null) => !!p && (p.courses.length > 0 || p.programs.length > 0);

function readLocal(school: string): Plan | null {
  try {
    const raw = localStorage.getItem(`${KEY}.${school}`);
    if (!raw) return null;
    const p = JSON.parse(raw) as Plan & { startYear?: number };
    // plans saved before flexible terms had only a start year (always fall)
    return { ...fresh(school), ...p, entry: p.entry ?? { year: p.startYear ?? new Date().getFullYear(), season: "fall" } };
  } catch { return null; }
}

export type SyncStatus = "local" | "loading" | "saved" | "saving" | "error" | "conflict";

export function usePlan(school: string | undefined, edition?: number | null) {
  const me = useMe();
  const user = me.data ?? null;
  const signedIn = !!user;
  const [plan, setPlan] = useState<Plan | null>(null);

  // ---- signed-out (or still finding out): the plan lives in this browser
  useEffect(() => {
    if (!school || signedIn) return;
    setPlan(readLocal(school) ?? fresh(school));
  }, [school, signedIn]);
  useEffect(() => { if (plan && !signedIn && !me.isLoading) localStorage.setItem(`${KEY}.${plan.school}`, JSON.stringify(plan)); }, [plan, signedIn, me.isLoading]);

  // ---- signed in: the plan lives in the account; edits autosave
  const plans = useQuery({ queryKey: ["plans", user?.id], queryFn: api.plans, enabled: signedIn, staleTime: 30_000 });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus_] = useState<SyncStatus>("local");
  const [importOffer, setImportOffer] = useState<Plan | null>(null);
  const version = useRef(0);
  const creating = useRef(false);                    // guards the one-time first-plan creation
  const synced = useRef<Plan | null>(null);          // the last plan object known to match the server
  const activeKey = school ? `degreebuddy.activePlan.${school}` : "";
  const refetchPlans = plans.refetch;                // stable; the query result object itself changes every render

  const adopt = useCallback((id: string, ver: number, p: Plan) => {
    setActiveId(id); version.current = ver; synced.current = p; setPlan(p); setStatus_("saved");
    if (activeKey) localStorage.setItem(activeKey, id);
  }, [activeKey]);

  const load = useCallback(async (id: string) => {
    setStatus_("loading");
    const f = await api.plan(id);
    adopt(f.id, f.version, fromData(school!, f.data));
  }, [adopt, school]);

  useEffect(() => {
    if (!signedIn) { setActiveId(null); setImportOffer(null); setStatus_("local"); synced.current = null; return; }
    if (!school || !plans.data || activeId || importOffer) return;
    const list = plans.data;
    if (list.length) {
      const want = localStorage.getItem(activeKey);
      load((list.find((p) => p.id === want) ?? list[0]).id).catch(() => setStatus_("error"));
      return;
    }
    const local = readLocal(school);
    if (hasContent(local)) { setImportOffer(local); setPlan(local); setStatus_("loading"); return; }   // wait for the student's choice
    if (creating.current) return;
    creating.current = true;
    const p = fresh(school);
    api.createPlan("My plan", toData(p), edition ?? null).then((f) => { adopt(f.id, f.version, p); refetchPlans(); }).catch(() => setStatus_("error")).finally(() => { creating.current = false; });
  }, [signedIn, school, plans.data, activeId, importOffer, activeKey, load, adopt, edition, refetchPlans]);

  // debounced autosave; skipped while the plan is exactly what the server has
  useEffect(() => {
    if (!signedIn || !activeId || !plan || plan === synced.current || status === "conflict") return;
    setStatus_("saving");
    const t = setTimeout(async () => {
      try {
        const f = await api.savePlan(activeId, version.current, { data: toData(plan) });
        version.current = f.version; synced.current = plan; setStatus_("saved");
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) setStatus_("conflict"); else setStatus_("error");
      }
    }, 800);
    return () => clearTimeout(t);
  }, [plan, signedIn, activeId, status]);

  // ---- edits. `cur` is the newest plan even between renders, so several edits in one click build on each other
  const cur = useRef<Plan | null>(null);
  cur.current = plan;
  const [undo, setUndo] = useState<{ label: string; before: Plan; after: Plan } | null>(null);
  const update = useCallback((fn: (p: Plan) => Plan) => { if (cur.current) { cur.current = fn(cur.current); setPlan(cur.current); } }, []);
  /** An edit that takes something away: the plan before it is kept, so one click brings it back. */
  const undoable = useCallback((label: string, fn: (p: Plan) => Plan) => { const before = cur.current; if (!before) return; update(fn); setUndo({ label, before, after: cur.current! }); }, [update]);
  const actions = useMemo(() => ({
    addCourse: (c: PlannedCourse) => update((p) => p.courses.some((x) => x.code === c.code) ? p : { ...p, courses: [...p.courses, c] }),
    removeCourse: (code: string) => undoable(`${code.startsWith("FREE-ELECTIVE") ? "Free elective" : code} removed`, (p) => ({ ...p, courses: p.courses.filter((c) => c.code !== code) })),
    moveCourse: (code: string, term: number) => update((p) => ({
      ...p, courses: p.courses.map((c) => c.code !== code ? c : { ...c, term, status: term < 0 ? "completed" : c.status === "completed" ? "planned" : c.status, source: term < 0 ? (c.source === "resident" ? "by_exam" : c.source) : "resident" }),
    })),
    setStatus: (code: string, status: PlannedCourse["status"]) => update((p) => ({ ...p, courses: p.courses.map((c) => c.code === code ? { ...c, status } : c) })),
    setOverride: (code: string, override: CourseOverride | null) => update((p) => ({ ...p, courses: p.courses.map((c) => { if (c.code !== code) return c; const { override: _old, ...rest } = c; void _old; return override ? { ...rest, override } : rest; }) })),
    setGradeFloors: (items: { code: string; grade: string }[]) => update((p) => ({ ...p, courses: p.courses.map((c) => { const g = items.find((i) => i.code === c.code); return g ? { ...c, grade_floor: g.grade } : c; }) })),
    clearGradeFloor: (code: string) => update((p) => ({ ...p, courses: p.courses.map((c) => { if (c.code !== code) return c; const { grade_floor: _g, ...rest } = c; void _g; return rest; }) })),
    toggleProgram: (slug: string) => update((p) => ({ ...p, programs: p.programs.includes(slug) ? p.programs.filter((s) => s !== slug) : [...p.programs, slug] })),
    setEntry: (entry: Entry) => update((p) => ({ ...p, entry })),
    setShowSummers: (showSummers: boolean) => update((p) => ({ ...p, showSummers })),
    replaceCourses: (courses: PlannedCourse[]) => undoable("Plan changed", (p) => ({ ...p, courses })),
    setStatuses: (codes: string[], status: PlannedCourse["status"]) => undoable(`${codes.length} course${codes.length === 1 ? "" : "s"} marked ${status === "completed" ? "done" : "in progress"}`, (p) => ({ ...p, courses: p.courses.map((c) => codes.includes(c.code) ? { ...c, status } : c) })),
    reset: () => undoable("Plan cleared", (p) => ({ ...fresh(p.school), entry: p.entry })),
  }), [update, undoable]);

  const refresh = () => refetchPlans();
  const cloud = {
    signedIn, user, status, plans: (plans.data ?? []) as PlanMeta[], activeId, version: () => version.current,
    importOffer,
    /** Save the browser's plan to the account as the first plan. */
    importLocal: async () => {
      if (!importOffer) return;
      const f = await api.createPlan("My plan", toData(importOffer), edition ?? null);
      adopt(f.id, f.version, importOffer); setImportOffer(null); refresh();
    },
    skipImport: async () => {
      if (!school) return;
      const p = fresh(school);
      const f = await api.createPlan("My plan", toData(p), edition ?? null);
      adopt(f.id, f.version, p); setImportOffer(null); refresh();
    },
    switchTo: async (id: string) => { if (id !== activeId) await load(id); },
    create: async (name: string) => {
      if (!school) return;
      const p = { ...fresh(school), entry: plan?.entry ?? fresh(school).entry };
      const f = await api.createPlan(name, toData(p), edition ?? null);
      adopt(f.id, f.version, p); refresh();
    },
    rename: async (name: string) => {
      if (!activeId) return;
      const f = await api.savePlan(activeId, version.current, { name }); version.current = f.version; refresh();
    },
    remove: async () => {
      if (!activeId) return;
      await api.deletePlan(activeId);
      const rest = (await api.plans()).filter((p) => p.id !== activeId);
      refresh();
      if (rest.length) await load(rest[0].id);
      else {
        const p = fresh(school!); const f = await api.createPlan("My plan", toData(p), edition ?? null); adopt(f.id, f.version, p); refresh();
      }
    },
    restore: async (v: number) => {
      if (!activeId) return;
      const f = await api.restorePlan(activeId, version.current, v);
      adopt(f.id, f.version, fromData(school!, f.data)); refresh();
    },
    /** After a conflict: take the server's copy. */
    useServerCopy: async () => { if (activeId) await load(activeId); },
    /** After a conflict: keep this tab's copy and save it over the server's. */
    keepMine: async () => {
      if (!activeId || !plan) return;
      const cur = await api.plan(activeId);
      version.current = cur.version; synced.current = null; setStatus_("saving"); setPlan({ ...plan });
    },
  };
  // only while nothing else has changed since: undoing later would throw that change away
  const undoLast = undo && undo.after === plan ? { label: undo.label, run: () => { setPlan(undo.before); setUndo(null); }, dismiss: () => setUndo(null) } : null;
  return { plan, ...actions, cloud, undoLast };
}

/** What the before-college bucket is called for this school: "Credit before <short name>", from the school pack. */
export const beforeLabel = (school?: { name: string; theme?: { short_name?: string } } | null) => `Credit before ${school?.theme?.short_name ?? school?.name ?? "college"}`;
