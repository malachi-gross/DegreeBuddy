"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { usePlan } from "@/lib/plan";

type Cloud = ReturnType<typeof usePlan>["cloud"];
const LABEL = { local: "", loading: "Loading…", saved: "Saved", saving: "Saving…", error: "Could not save. Retrying on your next change.", conflict: "" } as const;

/** Plan switcher, save status and the import / conflict banners for a signed-in student. Signed-out students get a quiet nudge. */
export default function PlanBar({ cloud }: { cloud: Cloud }) {
  const [hist, setHist] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = (f: () => Promise<unknown>) => f().then(() => setErr(null)).catch((e) => setErr(e instanceof Error ? e.message : "Something went wrong."));

  if (!cloud.signedIn) {
    return <p className="mb-3 rounded-2xl bg-white px-4 py-2 text-sm text-ink-2">Your plan is saved only in this browser. <Link href="/signin" className="font-semibold text-ink underline">Sign in</Link> to keep it in your account.</p>;
  }
  const active = cloud.plans.find((p) => p.id === cloud.activeId);

  return (
    <div className="mb-4 space-y-2">
      {cloud.importOffer && (
        <div role="region" aria-label="Import your plan" className="rounded-[22px] bg-white p-4">
          <p className="font-semibold">Save the plan from this browser to your account?</p>
          <p className="text-sm text-ink-2">It has {cloud.importOffer.courses.length} course{cloud.importOffer.courses.length === 1 ? "" : "s"} and {cloud.importOffer.programs.length} tracked program{cloud.importOffer.programs.length === 1 ? "" : "s"}.</p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => run(cloud.importLocal)} className="rounded-full bg-ink px-5 py-2 text-sm font-semibold text-white">Save it to my account</button>
            <button onClick={() => run(cloud.skipImport)} className="rounded-full bg-canvas px-5 py-2 text-sm font-semibold">Start a new plan</button>
          </div>
        </div>
      )}
      {cloud.status === "conflict" && (
        <div role="alert" className="rounded-[22px] bg-[#fff1e4] p-4">
          <p className="font-semibold">This plan was changed somewhere else.</p>
          <p className="text-sm text-ink-2">Another tab or device saved a newer version. Choose which one to keep.</p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => run(cloud.useServerCopy)} className="rounded-full bg-ink px-5 py-2 text-sm font-semibold text-white">Load the newer version</button>
            <button onClick={() => run(cloud.keepMine)} className="rounded-full bg-white px-5 py-2 text-sm font-semibold">Keep what I have here</button>
          </div>
        </div>
      )}
      {!cloud.importOffer && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold">Plan
            <select aria-label="Saved plan" value={cloud.activeId ?? ""} onChange={(e) => run(() => cloud.switchTo(e.target.value))} className="max-w-48 bg-transparent">
              {cloud.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <button onClick={() => { const n = prompt("Name for the new plan", `Plan ${cloud.plans.length + 1}`); if (n?.trim()) run(() => cloud.create(n.trim())); }} className="rounded-full bg-white px-4 py-2 text-sm font-semibold hover:bg-ink/5">New plan</button>
          <button onClick={() => { const n = prompt("Rename plan", active?.name ?? ""); if (n?.trim()) run(() => cloud.rename(n.trim())); }} className="rounded-full bg-white px-4 py-2 text-sm font-semibold hover:bg-ink/5">Rename</button>
          <button onClick={() => setHist(true)} className="rounded-full bg-white px-4 py-2 text-sm font-semibold hover:bg-ink/5">History</button>
          <button onClick={() => { if (confirm(`Delete “${active?.name}” and its history?`)) run(cloud.remove); }} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-warn-ink hover:bg-ink/5">Delete</button>
          <span role="status" aria-live="polite" className="px-2 text-sm text-ink-2">{LABEL[cloud.status]}</span>
        </div>
      )}
      {err && <p role="alert" className="text-sm text-warn-ink">{err}</p>}
      {hist && cloud.activeId && <History id={cloud.activeId} onClose={() => setHist(false)} onRestore={(v) => run(async () => { await cloud.restore(v); setHist(false); })} />}
    </div>
  );
}

function History({ id, onClose, onRestore }: { id: string; onClose: () => void; onRestore: (v: number) => void }) {
  const q = useQuery({ queryKey: ["versions", id], queryFn: () => api.planVersions(id), gcTime: 0 });
  return (
    <div role="dialog" aria-modal="true" aria-label="Plan history" className="fixed inset-0 z-30 grid place-items-center bg-ink/30 p-4" onClick={onClose}>
      <div className="max-h-[80vh] w-full max-w-md overflow-auto rounded-[26px] bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold">Plan history</h2>
        <p className="text-sm text-ink-2">The last 20 saves. Restoring keeps the current plan in history too.</p>
        <ul className="mt-3 space-y-2">
          {q.isLoading && <li className="text-ink-2">Loading…</li>}
          {q.data?.length === 0 && <li className="text-ink-2">No earlier versions yet.</li>}
          {q.data?.map((v) => (
            <li key={v.version} className="flex items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-2.5">
              <span className="text-sm"><b>{new Date(v.saved_at).toLocaleString()}</b><br />{v.courses} course{v.courses === 1 ? "" : "s"}</span>
              <button onClick={() => onRestore(v.version)} className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold">Restore</button>
            </li>
          ))}
        </ul>
        <button onClick={onClose} className="mt-4 rounded-full bg-ink px-5 py-2 text-sm font-semibold text-white">Close</button>
      </div>
    </div>
  );
}
