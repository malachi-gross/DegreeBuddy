"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, LifeBuoy, RotateCcw, SkipForward } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSchool } from "@/app/providers";
import { OfferingChip } from "@/components/OfferingTag";
import { Select } from "@/components/controls";
import { waitCost } from "@/components/SwapDialog";
import { Button, Card } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useTitle } from "@/lib/useTitle";
import { cohortOf, toStudent, usePlan } from "@/lib/plan";
import type { RegItem, RegSession } from "@/lib/types";

const LABEL = { critical: "Critical", watch: "Watch", flexible: "Flexible", unknown: "Check" } as const;
const TONE = { critical: "bg-bad-tint", watch: "bg-warn-bg", flexible: "bg-canvas", unknown: "bg-canvas" } as const;
const key = (school: string) => `degreebuddy.registration.${school}`;

/** Registration day. DegreeBuddy never signs in to the school's portal or enrolls anyone: the student enrolls there, then taps here, and every tap is saved at once. */
export default function RegisterPage() {
  const { school, edition } = useSchool();
  useTitle("Registration day", school?.theme?.short_name ?? school?.name);
  const { plan, addCourse, removeCourse } = usePlan(school?.slug, edition);
  const [token, setToken] = useState<string | null>(null);
  const [session, setSession] = useState<RegSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState<number | null>(null);
  const [applied, setApplied] = useState(false);

  useEffect(() => { if (school) setToken(localStorage.getItem(key(school.slug))); }, [school]);
  useEffect(() => {
    if (!token) return;
    api.registration(token).then(setSession).catch((e) => { if (e instanceof ApiError && e.status === 404) { setToken(null); if (school) localStorage.removeItem(key(school.slug)); } });
  }, [token, school]);

  const cohort = plan ? cohortOf(plan.entry) : null;
  const calendar = useQuery({ queryKey: ["calendar", edition, cohort], queryFn: () => api.calendar(edition!, cohort!), enabled: edition != null && cohort != null, staleTime: Infinity });
  const label = useCallback((o: number) => calendar.data?.slots.find((x) => x.ordinal === o)?.label ?? `Term ${o + 1}`, [calendar.data]);
  const terms = useMemo(() => {
    const t = new Set((plan?.courses ?? []).filter((c) => c.status === "planned" && c.term >= 0 && !c.placeholder).map((c) => c.term));
    return [...t].sort((a, b) => a - b);
  }, [plan]);
  const isOpen = (t: number) => calendar.data?.slots.find((x) => x.ordinal === t)?.open !== false;
  const chosen = term ?? terms.find(isOpen) ?? terms[0] ?? null;      // not a semester that is over but still has planned courses

  async function run(fn: () => Promise<RegSession>) {
    setBusy(true); setError(null);
    try { setSession(await fn()); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409 && token) { setError("This changed in another window. Showing the latest."); setSession(await api.registration(token)); }
      else setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally { setBusy(false); }
  }
  async function start() {
    if (!plan || edition == null || chosen == null || !school) return;
    setBusy(true); setError(null);
    try {
      const s = await api.startRegistration(edition, toStudent(plan), plan.programs, chosen);
      localStorage.setItem(key(school.slug), s.token!); setToken(s.token!); setSession(s); setApplied(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start."); } finally { setBusy(false); }
  }
  const tap = (code: string, action: "got_it" | "full" | "undo" | "skip") => token && session && run(() => api.registrationTap(token, code, action, session.version));
  const useSwap = (code: string, to: string) => token && session && run(() => api.registrationSwap(token, code, to, session.version));
  const leave = () => { if (school) localStorage.removeItem(key(school.slug)); setToken(null); setSession(null); };
  const applyToPlan = () => {
    if (!session || !plan) return;
    for (const { from, to } of session.summary.swapped) {
      const old = plan.courses.find((c) => c.code === from && c.term === session.term);
      const nw = session.items.find((i) => i.code === to);
      if (old) removeCourse(old.code);
      if (nw) addCourse({ code: nw.code, title: nw.title, credits: nw.credits, term: session.term, status: "planned", source: "resident" });
    }
    setApplied(true);
  };

  const items = session?.items ?? [];
  const current = items.find((i) => i.status === "full") ?? items.find((i) => i.status === "todo");
  const doneCount = items.filter((i) => i.status === "registered" || i.status === "swapped" || i.status === "dropped").length;

  return (
    <main className="mx-auto max-w-xl space-y-4 pb-16 pt-4">
      <Link href="/plan" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-ink-2 hover:text-ink"><ArrowLeft size={15} aria-hidden />Back to my plan</Link>
      <h1 className="font-display text-3xl font-bold leading-tight">{session ? `Registering for ${label(session.term)}` : "Registration day"}</h1>
      {error && <p role="alert" className="rounded-lg border-l-4 border-unk bg-surface px-3 py-2 text-sm font-semibold">{error}</p>}

      {!session && (
        <Card>
          {!plan || !calendar.data ? <p className="text-sm text-ink-2">Loading your plan…</p>
            : plan.programs.length === 0 ? <p>Track a major or minor first, so every swap can be checked against your degree. <Link href="/plan" className="font-bold underline">Go to my plan</Link></p>
            : terms.length === 0 ? <p>You have no planned courses in a future term. Add the classes you plan to take, then come back. <Link href="/plan" className="font-bold underline">Go to my plan</Link></p>
            : (
              <div className="space-y-4">
                <p className="text-base">We put your planned classes in the order to register for them, and find checked replacements if one is full. You enroll in {school?.portal?.portal ?? "your school's registration system"} as usual, then tap here.</p>
                <div className="flex flex-wrap items-center gap-3"><span className="text-sm font-bold">Which term?</span>
                  <Select label="Term to register for" value={chosen ?? 0} onChange={setTerm} options={terms.map((t) => ({ value: t, label: label(t) }))} /></div>
                <Button variant="primary" size="lg" className="min-h-11" disabled={busy || chosen == null} onClick={start}>{busy ? "Working it out…" : "Get my order"}</Button>
              </div>
            )}
        </Card>
      )}

      {session && !session.summary.done && (
        <>
          <p className="text-sm font-semibold text-ink-2" aria-live="polite">{doneCount} of {items.length} done</p>
          <div role="progressbar" aria-label="Registration progress" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={items.length} className="h-2 overflow-hidden rounded-sm border-2 border-ink bg-surface"><span className="block h-full bg-accent" style={{ width: `${(100 * doneCount) / Math.max(items.length, 1)}%` }} /></div>
          {current && <Current item={current} busy={busy} onTap={tap} onSwap={useSwap} />}
        </>
      )}

      {session?.summary.done && (
        <Card>
          <h2 className="flex items-center gap-2 text-xl font-bold"><Check size={20} className="text-ok" aria-hidden />All set for {label(session.term)}</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {session.summary.registered.length > 0 && <li><b>Registered:</b> {session.summary.registered.join(", ")}</li>}
            {session.summary.swapped.map((w) => <li key={w.from}><b>Swapped:</b> {w.from} for {w.to}</li>)}
            {session.summary.unresolved.length > 0 && <li className="font-semibold text-warn-ink"><b>Still need a plan for:</b> {session.summary.unresolved.join(", ")}. Check with your advisor.</li>}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {session.summary.swapped.length > 0 && !applied && <Button variant="primary" size="lg" className="min-h-11" onClick={applyToPlan}>Update my plan with the swaps</Button>}
            {applied && <p className="text-sm font-bold text-ok">Your plan is updated.</p>}
            <Button variant="secondary" size="lg" className="min-h-11" href="/plan">Back to my plan</Button>
          </div>
        </Card>
      )}

      {session && (
        <section aria-label="All classes in order">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-2">Your order</h2>
          <ol className="space-y-2">
            {items.map((i, n) => (
              <li key={i.code} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 px-3.5 py-2.5 ${i === current && !session.summary.done ? "border-ink bg-surface" : "border-ink/20 bg-surface"}`}>
                <span className="grid size-6 place-items-center rounded-full bg-ink text-xs font-bold text-on-ink">{n + 1}</span>
                <b className="text-sm">{i.code}</b><span className="min-w-0 flex-1 truncate text-sm text-ink-2">{i.title}</span>
                <Status item={i} />
                {(i.status === "registered" || i.status === "dropped" || i.status === "full") && <button disabled={busy} onClick={() => tap(i.code, "undo")} aria-label={`Undo ${i.code}`} className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-bold underline underline-offset-2"><RotateCcw size={12} aria-hidden />Undo</button>}
              </li>
            ))}
          </ol>
          <button onClick={leave} className="mt-4 min-h-11 text-sm font-bold underline underline-offset-2">Start over with a different term</button>
        </section>
      )}
    </main>
  );
}

function Status({ item }: { item: RegItem }) {
  const t = item.status === "registered" ? "Registered" : item.status === "swapped" ? `Swapped for ${item.swapped_to}` : item.status === "dropped" ? "Skipped" : item.status === "full" ? "Full" : null;
  return t ? <span className="rounded-md bg-tint px-2 py-0.5 text-xs font-bold">{t}</span> : <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${TONE[item.label]}`}>{LABEL[item.label]}</span>;
}

function Current({ item, busy, onTap, onSwap }: { item: RegItem; busy: boolean; onTap: (code: string, a: "got_it" | "full" | "undo" | "skip") => void; onSwap: (code: string, to: string) => void }) {
  if (item.status === "full") {
    return (
      <Card>
        <h2 className="flex items-center gap-2 text-xl font-bold"><LifeBuoy size={20} aria-hidden />{item.code} is full</h2>
        {item.swaps.length > 0 ? <p className="mt-1 text-sm text-ink-2">Each option below was checked against your degree audit and prerequisites.</p> : <p className="mt-1 text-sm">{item.swap_message || "No checked replacement was found."}{item.needed === false || item.wait ? "" : " Check with your advisor, or skip it for now."}</p>}
        <ul className="mt-3 space-y-2">
          {item.swaps.map((o) => (
            <li key={o.code} className="rounded-lg border-2 border-ink/20 bg-canvas px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-sm">{o.code}</b><span className="min-w-0 flex-1 text-sm text-ink-2">{o.title}</span><OfferingChip offering={o.offering} /></div>
              <p className="mt-1 text-xs text-ink-2">{o.certainty === "sure" ? "Counts the same way: your audit is unchanged." : `Check first: ${o.reasons.join(" ")}`}</p>
              <Button variant="accent" className="mt-2 min-h-11" disabled={busy} onClick={() => onSwap(item.code, o.code)}>Register for this instead</Button>
            </li>
          ))}
        </ul>
        {item.wait && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${TONE[item.wait.label]}`}><b>Or take it in {item.wait.to_label}.</b> {waitCost(item.wait)} Skip it here, then use the swap button on {item.code} in your plan to move it.</p>}
        <Button variant="secondary" className="mt-3 min-h-11" disabled={busy} onClick={() => onTap(item.code, "skip")}><SkipForward size={14} aria-hidden />Skip for now</Button>
      </Card>
    );
  }
  return (
    <Card>
      <p className="text-sm font-bold text-ink-2">{item.replaces ? `Register next (replaces ${item.replaces})` : "Register next"}</p>
      <h2 className="mt-1 font-display text-3xl font-bold leading-tight">{item.code}</h2>
      <p className="text-base text-ink-2">{item.title} · {item.credits} cr</p>
      <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${TONE[item.label]}`}><b>{LABEL[item.label]}.</b> {item.reason}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="primary" size="lg" className="min-h-12" disabled={busy} onClick={() => onTap(item.code, "got_it")}><Check size={16} aria-hidden />Got it</Button>
        <Button variant="secondary" size="lg" className="min-h-12" disabled={busy} onClick={() => onTap(item.code, "full")}>It&apos;s full</Button>
      </div>
      <p className="mt-3 text-xs text-ink-2">Enroll in {item.code} in your school&apos;s registration system, then tap here. We never sign in for you.</p>
    </Card>
  );
}
