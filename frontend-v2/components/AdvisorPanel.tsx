"use client";
import { useQuery } from "@tanstack/react-query";
import { Bot, Send, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { Button } from "./ui";

interface Msg { role: "user" | "assistant"; content: string }
const STARTERS = ["What should I take next term?", "Is my plan on track to graduate on time?", "Which requirement is furthest behind?"];

/** Side panel chat. `context` is a plain-text summary of the plan and audit built by the page; it never includes the student's name or email. */
export default function AdvisorPanel({ context, school, onClose }: { context: string; school: string; onClose: () => void }) {
  const me = useMe();
  const status = useQuery({ queryKey: ["advisor-status"], queryFn: api.advisorStatus, staleTime: 5 * 60_000 });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy]);

  const ask = async (q: string) => {
    const next = [...msgs, { role: "user" as const, content: q.slice(0, 2000) }];
    setMsgs(next); setText(""); setBusy(true); setErr(null);
    try { const r = await api.advisorChat(next.slice(-12), context, school); setMsgs([...next, { role: "assistant", content: r.reply }]); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Could not reach the advisor. Try again."); }
    finally { setBusy(false); }
  };
  const signedIn = !!me.data, enabled = status.data?.enabled;
  return (
    <div role="dialog" aria-modal="true" aria-label="Ask the advisor" className="fixed inset-0 z-40 flex justify-end bg-ink/40 print:hidden" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="flex h-full w-full max-w-md flex-col border-l-2 border-ink bg-surface" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><Bot size={18} aria-hidden /></span>
          <div className="flex-1"><h2 className="text-xl font-bold leading-tight">Ask your buddy</h2><p className="mt-0.5 text-sm text-ink-2">Answers use your plan and requirement audit. Not an official advisor.</p></div>
          <button onClick={onClose} aria-label="Close" autoFocus className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-5" aria-live="polite">
          {!signedIn && !me.isLoading && <p className="rounded-lg border-2 border-ink/20 p-4 text-sm">Sign in to chat. <Link href="/signin" className="font-bold underline">Sign in</Link> keeps your plan in your account and lets the buddy see it.</p>}
          {signedIn && enabled === false && <p className="rounded-lg border-2 border-dashed border-ink/30 p-4 text-sm text-ink-2">The advisor is not switched on for this server yet. It needs an Anthropic API key (<code>ANTHROPIC_API_KEY</code>).</p>}
          {signedIn && enabled && msgs.length === 0 && (
            <div className="space-y-2">
              <p className="text-sm text-ink-2">Try one of these, or ask your own question.</p>
              {STARTERS.map((s) => <button key={s} onClick={() => ask(s)} className="block w-full rounded-lg border-2 border-ink px-3.5 py-2 text-left text-sm font-semibold hover:bg-tint">{s}</button>)}
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`max-w-[92%] whitespace-pre-wrap rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "ml-auto bg-deep text-white" : "border-2 border-ink/15 bg-canvas"}`}>{m.content}</div>
          ))}
          {busy && <div className="w-fit rounded-xl border-2 border-ink/15 bg-canvas px-3.5 py-2.5 text-sm text-ink-2">Thinking…</div>}
          {err && <p role="alert" className="text-sm text-warn-ink">{err}</p>}
          <div ref={end} />
        </div>
        {signedIn && enabled && (
          <form className="flex gap-2 border-t-2 border-ink p-3" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) ask(text.trim()); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Ask about your plan…" aria-label="Your question" className="min-w-0 flex-1 rounded-md border-2 border-ink bg-canvas px-3 py-2 text-sm" />
            <Button variant="primary" disabled={busy || !text.trim()} aria-label="Send"><Send size={15} aria-hidden /></Button>
          </form>
        )}
      </div>
    </div>
  );
}
