"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp, SquarePen, Square, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BuddyAvatar, BuddyThinking } from "./BuddyMark";
import { Courses, PlanChange, Progress, Replies, Term } from "./Cards";
import Markdown from "./Markdown";
import { ApiError, api } from "@/lib/api";
import { applyOps, describeChanges, newId, programToggles, pushState, streamTurn, toHistory, toState, type BuddyEvent, type Card, type Msg, type Part } from "@/lib/buddy";
import { useMe } from "@/lib/auth";
import type { Plan, PlannedCourse } from "@/lib/plan";
import type { Slot } from "@/lib/types";

interface Props {
  plan: Plan;
  edition: number;
  school: string;                                   // the school's short name, for the greeting
  slots: Slot[];                                    // the terms on the board (labels and Add targets)
  names: Record<string, string>;                    // program slug -> name
  storageKey: string;
  onClose: () => void;
  replaceCourses: (c: PlannedCourse[]) => void;
  toggleProgram: (slug: string) => void;
  addCourse: (c: PlannedCourse) => void;
}

const KEEP = 40;
const load = (key: string): Msg[] => {
  try { const v = JSON.parse(localStorage.getItem(key) ?? "[]") as Msg[]; return Array.isArray(v) ? v.map((m) => ({ ...m, streaming: false })) : []; } catch { return []; }
};

function starters(plan: Plan): string[] {
  if (plan.programs.length === 0) return ["Help me pick a major or minor", "What can I do with Buddy?"];
  if (plan.courses.length === 0) return ["Build me a draft four-year plan", "What should I take my first semester?"];
  return ["What should I take next term?", "Is my plan on track to graduate on time?", "Check my plan for problems"];
}

/** Buddy: a docked, non-modal chat beside the plan. Streams answers, shows cards, and applies changes only when the student presses Apply. */
export default function BuddyPanel({ plan, edition, school, slots, names, storageKey, onClose, replaceCourses, toggleProgram, addCourse }: Props) {
  const me = useMe();
  const status = useQuery({ queryKey: ["advisor-status"], queryFn: api.advisorStatus, staleTime: 5 * 60_000 });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState("");
  const [ready, setReady] = useState<string | null>(null);      // the storage key whose saved chat has been loaded
  const abort = useRef<AbortController | null>(null);
  const turn = useRef("");
  const planRef = useRef(plan); planRef.current = plan;
  const lastPlan = useRef(plan);                               // the plan as of the last message, to describe what changed since
  const pushed = useRef("");
  const undo = useRef(new Map<string, { courses: PlannedCourse[]; programs: string[] }>());
  const list = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);

  const label = useCallback((t: number) => (t < 0 ? "before college" : slots.find((s) => s.ordinal === t)?.label ?? `term ${t}`), [slots]);

  // restore and save the conversation for this plan
  useEffect(() => { setMsgs(load(storageKey)); setReady(storageKey); lastPlan.current = planRef.current; }, [storageKey]);
  useEffect(() => {
    if (ready !== storageKey || busy) return;
    try { localStorage.setItem(storageKey, JSON.stringify(msgs.slice(-KEEP))); } catch { /* private mode or full: the chat just is not kept */ }
  }, [msgs, busy, storageKey, ready]);

  // keep the newest message in view unless the student scrolled up to read
  useEffect(() => { if (pinned.current) list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs, busy, phase]);
  const onScroll = () => { const el = list.current; if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };

  // while a turn is running, tell the server about edits the student makes on the page so Buddy sees them as it works
  useEffect(() => {
    if (!busy || !turn.current) return;
    const t = setTimeout(() => {
      const st = toState(plan, edition), key = JSON.stringify(st);
      if (key !== pushed.current) { pushed.current = key; pushState(turn.current, st); }
    }, 350);
    return () => clearTimeout(t);
  }, [plan, busy, edition]);

  const patchLast = (fn: (m: Msg) => Msg) => setMsgs((all) => (all.length ? [...all.slice(0, -1), fn(all[all.length - 1])] : all));
  const pushPart = (m: Msg, part: Part): Msg => ({ ...m, parts: [...m.parts, part] });
  const onEvent = (e: BuddyEvent) => {
    if (e.type === "status") setPhase(e.text);
    else if (e.type === "text") patchLast((m) => {
      const last = m.parts[m.parts.length - 1];
      return last?.kind === "text" ? { ...m, parts: [...m.parts.slice(0, -1), { kind: "text", text: last.text + e.text }] } : pushPart(m, { kind: "text", text: e.text });
    });
    else if (e.type === "card") patchLast((m) => pushPart(m, { kind: "card", card: e.card }));
    else if (e.type === "error") patchLast((m) => ({ ...m, error: e.message }));
  };

  const ask = async (q: string, base: Msg[] = msgs) => {
    const question = q.trim().slice(0, 2000);
    if (!question || busy) return;
    const changes = describeChanges(lastPlan.current, planRef.current, label, names);
    const user: Msg = { id: newId(), role: "user", parts: [{ kind: "text", text: question }] };
    const reply: Msg = { id: newId(), role: "assistant", parts: [], streaming: true };
    const history = toHistory([...base, user]);
    setMsgs([...base, user, reply]); setText(""); setBusy(true); setPhase("Reading your plan"); pinned.current = true;
    lastPlan.current = planRef.current;
    turn.current = newId(); pushed.current = JSON.stringify(toState(planRef.current, edition));
    const ctl = new AbortController(); abort.current = ctl;
    try {
      await streamTurn({ messages: history, state: toState(planRef.current, edition), turn_id: turn.current, changes }, onEvent, ctl.signal);
    } catch (e) {
      if (!ctl.signal.aborted) patchLast((m) => ({ ...m, error: e instanceof ApiError ? (e.status === 429 ? e.message : e.status === 401 ? "Sign in to chat with Buddy." : "Buddy could not answer right now. Try again.") : "Could not reach Buddy. Check your connection and try again." }));
    } finally {
      patchLast((m) => ({ ...m, streaming: false }));
      setBusy(false); setPhase(""); abort.current = null;
      setTimeout(() => input.current?.focus(), 0);
    }
  };
  const stop = () => abort.current?.abort();
  const retry = () => {
    const lastUser = [...msgs].reverse().find((m) => m.role === "user");
    const q = lastUser?.parts.find((p) => p.kind === "text");
    if (!q || q.kind !== "text") return;
    ask(q.text, msgs.slice(0, msgs.lastIndexOf(lastUser!)));
  };
  const fresh = () => { abort.current?.abort(); setMsgs([]); setBusy(false); undo.current.clear(); lastPlan.current = planRef.current; try { localStorage.removeItem(storageKey); } catch { /* nothing stored */ } };

  // cards
  const setCardState = (id: string, state: "applied" | "dismissed" | "undone" | undefined) =>
    setMsgs((all) => all.map((m) => ({ ...m, parts: m.parts.map((p) => (p.kind === "card" && p.card.type === "plan_change" && p.card.id === id ? { ...p, state } : p)) })));
  const apply = (card: Extract<Card, { type: "plan_change" }>) => {
    const p = planRef.current, next = applyOps(p, card.ops);
    undo.current.set(card.id, { courses: p.courses, programs: p.programs });
    replaceCourses(next.courses);
    programToggles(p.programs, next.programs).forEach(toggleProgram);
    setCardState(card.id, "applied");
  };
  const revert = (id: string) => {
    const snap = undo.current.get(id);
    if (!snap) return;
    const p = planRef.current;
    replaceCourses(snap.courses);
    programToggles(p.programs, snap.programs).forEach(toggleProgram);
    undo.current.delete(id); setCardState(id, "undone");
  };
  const inPlan = (code: string) => { const c = planRef.current.courses.find((x) => x.code === code); return c ? label(c.term) : null; };

  const signedIn = !!me.data, enabled = status.data?.enabled;
  const chips = useMemo(() => starters(plan), [plan]);
  const lastReplies = (() => { const m = msgs[msgs.length - 1]; if (!m || m.role !== "assistant" || busy) return null; const p = [...m.parts].reverse().find((x) => x.kind === "card" && x.card.type === "replies"); return p && p.kind === "card" && p.card.type === "replies" ? p.card : null; })();

  return (
    <aside aria-label="Buddy" onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="print:hidden fixed inset-x-0 bottom-0 z-40 flex h-[62vh] flex-col overflow-hidden rounded-t-2xl border-2 border-b-0 border-ink bg-surface shadow-pop lg:sticky lg:top-4 lg:z-10 lg:h-[calc(100vh-2rem)] lg:w-[26rem] lg:shrink-0 lg:rounded-2xl lg:border-b-2 xl:w-[28rem]">
      <header className="flex items-center gap-3 border-b-2 border-ink bg-tint px-4 py-3">
        <BuddyAvatar size={38} thinking={busy} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold leading-tight">Buddy</h2>
          <p className="truncate text-xs text-ink-2">{busy ? phase || "Working" : "Plans, prerequisites and what is left"}</p>
        </div>
        {msgs.length > 0 && <button onClick={fresh} aria-label="New conversation" title="New conversation" className="grid size-8 place-items-center rounded-md hover:bg-surface"><SquarePen size={16} aria-hidden /></button>}
        <button onClick={onClose} aria-label="Close Buddy" className="grid size-8 place-items-center rounded-md hover:bg-surface"><X size={18} aria-hidden /></button>
      </header>

      <div ref={list} onScroll={onScroll} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-4" aria-live="polite" aria-busy={busy}>
        {!signedIn && !me.isLoading && (
          <div className="rounded-xl border-2 border-ink/20 p-4 text-sm"><p className="font-semibold">Sign in to chat with Buddy.</p><p className="mt-1 text-ink-2">Buddy reads your plan and requirements and can suggest changes. Signing in also keeps your plan in your account.</p><Link href="/signin" className="mt-3 inline-block font-bold underline">Sign in</Link></div>
        )}
        {signedIn && enabled === false && <p className="rounded-xl border-2 border-dashed border-ink/30 p-4 text-sm text-ink-2">Buddy is not switched on for this server yet. It needs an Anthropic API key (<code>ANTHROPIC_API_KEY</code>).</p>}

        {signedIn && enabled && msgs.length === 0 && (
          <div className="buddy-rise space-y-4 pt-2">
            <div className="flex flex-col items-start gap-3">
              <BuddyAvatar size={52} />
              <div><p className="font-display text-xl font-bold leading-tight">Hi, I&apos;m Buddy.</p><p className="mt-1 text-sm text-ink-2">I can see your {school} plan as you change it. Ask me anything, or let me suggest changes you can apply with one click.</p></div>
            </div>
            <div className="space-y-2">
              {chips.map((s) => <button key={s} onClick={() => ask(s)} className="block w-full rounded-xl border-2 border-ink px-3.5 py-2.5 text-left text-sm font-semibold hover:bg-tint">{s}</button>)}
            </div>
          </div>
        )}

        {msgs.map((m, mi) => m.role === "user" ? (
          <div key={m.id} className="buddy-rise ml-auto w-fit max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-deep px-3.5 py-2 text-sm leading-relaxed text-white">{m.parts.map((p) => (p.kind === "text" ? p.text : "")).join("")}</div>
        ) : (
          <div key={m.id} className="flex gap-2.5">
            {(m.parts.length > 0 || !m.streaming) && <div className="pt-0.5"><BuddyAvatar size={26} /></div>}
            <div className={`min-w-0 flex-1 space-y-2.5 text-sm leading-relaxed ${m.parts.length === 0 && m.streaming ? "" : ""}`}>
              {m.parts.map((p, pi) => {
                if (p.kind === "text") {
                  const tail = m.streaming && pi === m.parts.length - 1 && busy;
                  return <div key={pi}><Markdown text={p.text} />{tail && <span aria-hidden className="buddy-caret" />}</div>;
                }
                const c = p.card;
                if (c.type === "plan_change") return <PlanChange key={pi} card={c} state={p.state} canUndo={undo.current.has(c.id)} onApply={() => apply(c)} onDismiss={() => setCardState(c.id, "dismissed")} onUndo={() => revert(c.id)} />;
                if (c.type === "courses") return <Courses key={pi} card={c} slots={slots} inPlan={inPlan} onAdd={addCourse} />;
                if (c.type === "progress") return <Progress key={pi} card={c} />;
                if (c.type === "term") return <Term key={pi} card={c} />;
                return null;
              })}
              {m.streaming && busy && mi === msgs.length - 1 && (m.parts.length === 0 || m.parts[m.parts.length - 1].kind === "card") && <BuddyThinking status={phase} />}
              {m.streaming && busy && mi === msgs.length - 1 && m.parts.length > 0 && m.parts[m.parts.length - 1].kind === "text" && phase && phase !== "Reading your plan" && phase !== "Thinking it through" && (
                <p className="text-xs font-semibold text-ink-3">{phase}…</p>
              )}
              {m.error && (
                <div role="alert" className="rounded-lg border-l-4 border-bad bg-bad-tint px-3 py-2 text-[13px]">
                  {m.error}{mi === msgs.length - 1 && !busy && <> <button onClick={retry} className="font-bold underline">Try again</button></>}
                </div>
              )}
            </div>
          </div>
        ))}
        {lastReplies && <Replies card={lastReplies} onPick={ask} disabled={busy} />}
      </div>

      {signedIn && enabled && (
        <form className="border-t-2 border-ink bg-surface p-3" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <div className="flex items-end gap-2 rounded-xl border-2 border-ink bg-canvas p-1.5 focus-within:shadow-[0_0_0_3px_var(--color-accent)]">
            <textarea ref={input} value={text} rows={1} maxLength={2000} placeholder="Ask about your plan…" aria-label="Message Buddy" disabled={false}
              onChange={(e) => { setText(e.target.value); e.currentTarget.style.height = "auto"; e.currentTarget.style.height = Math.min(e.currentTarget.scrollHeight, 140) + "px"; }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text); } }}
              className="max-h-[140px] min-h-[36px] flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-ink-3" />
            {busy ? (
              <button type="button" onClick={stop} aria-label="Stop" className="grid size-9 shrink-0 place-items-center rounded-lg bg-ink text-on-ink hover:opacity-90"><Square size={13} fill="currentColor" aria-hidden /></button>
            ) : (
              <button type="submit" disabled={!text.trim()} aria-label="Send" className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-ink hover:brightness-110 disabled:opacity-40"><ArrowUp size={17} strokeWidth={2.5} aria-hidden /></button>
            )}
          </div>
          <p className="mt-1.5 px-1 text-[11px] leading-tight text-ink-3">Buddy can make mistakes. It is not an official degree audit; confirm big decisions with your advisor.</p>
        </form>
      )}
    </aside>
  );
}
