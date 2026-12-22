"use client";
import { Button } from "./ui";
import ShareDialog from "./ShareDialog";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { usePlan } from "@/lib/plan";
import { Select } from "@/components/controls";
import { Menu } from "@/components/Menu";
import { Ellipsis, X } from "lucide-react";

type Cloud = ReturnType<typeof usePlan>["cloud"];
const LABEL = { local: "", loading: "Loading…", saved: "Saved", saving: "Saving…", error: "Could not save. Retrying on your next change.", conflict: "" } as const;

/** Plan switcher, save status and the import / conflict banners for a signed-in student. Signed-out students get a quiet nudge. */
export default function PlanBar({ cloud }: { cloud: Cloud }) {
  const [hist, setHist] = useState(false);
  const [share, setShare] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = (f: () => Promise<unknown>) => f().then(() => setErr(null)).catch((e) => setErr(e instanceof Error ? e.message : "Something went wrong."));

  const [hideNote, setHideNote] = useState(true);
  useEffect(() => { try { setHideNote(localStorage.getItem("degreebuddy.hideLocalNote") === "1"); } catch { setHideNote(false); } }, []);
  if (!cloud.signedIn) {
    if (hideNote) return null;
    return (
      <p className="mb-3 flex items-start gap-2 text-[13px] text-ink-2 print:hidden">
        <span className="min-w-0 flex-1">Saved only in this browser. <Link href="/signin" className="font-semibold text-ink underline">Sign in</Link> to keep it in your account and share it with a link.</span>
        <button onClick={() => { try { localStorage.setItem("degreebuddy.hideLocalNote", "1"); } catch { /* private mode */ } setHideNote(true); }} aria-label="Dismiss" className="-mt-0.5 rounded p-0.5 hover:bg-ink/10"><X size={14} /></button>
      </p>
    );
  }
  const active = cloud.plans.find((p) => p.id === cloud.activeId);

  return (
    <div className="mb-4 space-y-2 print:hidden">
      {cloud.importOffer && (
        <div role="region" aria-label="Import your plan" className="rounded-xl bg-surface p-4">
          <p className="font-semibold">Save the plan from this browser to your account?</p>
          <p className="text-sm text-ink-2">It has {cloud.importOffer.courses.length} course{cloud.importOffer.courses.length === 1 ? "" : "s"} and {cloud.importOffer.programs.length} tracked program{cloud.importOffer.programs.length === 1 ? "" : "s"}.</p>
          <div className="mt-2 flex gap-2">
            <Button variant="primary" size="lg" onClick={() => run(cloud.importLocal)}>Save it to my account</Button>
            <Button variant="ghost" size="lg" onClick={() => run(cloud.skipImport)}>Start a new plan</Button>
          </div>
        </div>
      )}
      {cloud.status === "conflict" && (
        <div role="alert" className="rounded-xl bg-warn-bg p-4">
          <p className="font-semibold">This plan was changed somewhere else.</p>
          <p className="text-sm text-ink-2">Another tab or device saved a newer version. Choose which one to keep.</p>
          <div className="mt-2 flex gap-2">
            <Button variant="primary" size="lg" onClick={() => run(cloud.useServerCopy)}>Load the newer version</Button>
            <Button variant="secondary" size="lg" onClick={() => run(cloud.keepMine)}>Keep what I have here</Button>
          </div>
        </div>
      )}
      {!cloud.importOffer && (
        <div className="flex flex-wrap items-center gap-2">
          <Select label="Saved plan" prefix="Plan" className="max-w-56" value={cloud.activeId ?? ""} onChange={(id) => run(() => cloud.switchTo(id))} options={cloud.plans.map((p) => ({ value: p.id, label: p.name }))} />
          <Button variant="secondary" size="md" onClick={() => setShare(true)} disabled={!cloud.activeId || cloud.status === "saving" || cloud.status === "conflict"}>Share</Button>
          <Menu label="Plan options" button={<><Ellipsis size={16} aria-hidden /><span className="sr-only">Plan options</span></>} items={[
            { label: "New plan…", onClick: () => { const n = prompt("Name for the new plan", `Plan ${cloud.plans.length + 1}`); if (n?.trim()) run(() => cloud.create(n.trim())); } },
            { label: "Rename…", onClick: () => { const n = prompt("Rename plan", active?.name ?? ""); if (n?.trim()) run(() => cloud.rename(n.trim())); } },
            { label: "History", onClick: () => setHist(true) },
            { label: "Delete plan…", danger: true, divider: true, onClick: () => { if (confirm(`Delete “${active?.name}” and its history?`)) run(cloud.remove); } },
          ]} />
          <span role="status" aria-live="polite" className="px-2 text-sm text-ink-2">{LABEL[cloud.status]}</span>
        </div>
      )}
      {err && <p role="alert" className="text-sm text-warn-ink">{err}</p>}
      {share && cloud.activeId && <ShareDialog planId={cloud.activeId} onClose={() => setShare(false)} />}
      {hist && cloud.activeId && <History id={cloud.activeId} onClose={() => setHist(false)} onRestore={(v) => run(async () => { await cloud.restore(v); setHist(false); })} />}
    </div>
  );
}

function History({ id, onClose, onRestore }: { id: string; onClose: () => void; onRestore: (v: number) => void }) {
  const q = useQuery({ queryKey: ["versions", id], queryFn: () => api.planVersions(id), gcTime: 0 });
  return (
    <div role="dialog" aria-modal="true" aria-label="Plan history" className="fixed inset-0 z-30 grid place-items-center bg-ink/30 p-4" onClick={onClose}>
      <div className="max-h-[80vh] w-full max-w-md overflow-auto rounded-xl border-2 border-ink bg-surface p-5 shadow-pop" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold">Plan history</h2>
        <p className="text-sm text-ink-2">The last 20 saves. Restoring keeps the current plan in history too.</p>
        <ul className="mt-3 space-y-2">
          {q.isLoading && <li className="text-ink-2">Loading…</li>}
          {q.data?.length === 0 && <li className="text-ink-2">No earlier versions yet.</li>}
          {q.data?.map((v) => (
            <li key={v.version} className="flex items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-2.5">
              <span className="text-sm"><b>{new Date(v.saved_at).toLocaleString()}</b><br />{v.courses} course{v.courses === 1 ? "" : "s"}</span>
              <Button variant="secondary" size="sm" onClick={() => onRestore(v.version)}>Restore</Button>
            </li>
          ))}
        </ul>
        <Button variant="primary" size="lg" onClick={onClose} className="mt-4">Close</Button>
      </div>
    </div>
  );
}
