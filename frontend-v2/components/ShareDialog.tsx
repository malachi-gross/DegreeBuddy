"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "./ui";

/** Makes a read-only link to a snapshot of the saved plan, and lists / removes earlier links. The token is shown once; only its hash is stored. */
export default function ShareDialog({ planId, onClose }: { planId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const list = useQuery({ queryKey: ["shares"], queryFn: api.shares, gcTime: 0 });
  const make = useMutation({
    mutationFn: () => api.createShare(planId),
    onSuccess: (r) => { setUrl(`${window.location.origin}/s/${r.token}`); setCopied(false); qc.invalidateQueries({ queryKey: ["shares"] }); },
  });
  const revoke = useMutation({ mutationFn: (id: number) => api.revokeShare(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["shares"] }) });
  const copy = async () => {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* the field is selectable as a fallback */ }
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Share your plan" className="fixed inset-0 z-30 grid place-items-center bg-ink/30 p-4 print:hidden" onClick={onClose}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="max-h-[85vh] w-full max-w-md overflow-auto rounded-xl border-2 border-ink bg-white p-5 shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">Share your plan</h2>
          <button onClick={onClose} aria-label="Close" autoFocus className="rounded-md p-1 hover:bg-canvas"><X size={18} /></button>
        </div>
        <p className="mt-1 text-sm text-ink-2">Anyone with the link can view a read-only copy of this plan as it is right now. Later changes are not included, and your email is never shown. Links expire after 90 days.</p>
        {url ? (
          <div className="mt-4 space-y-2">
            <input readOnly value={url} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} className="w-full rounded-2xl bg-canvas px-3.5 py-2.5 text-sm" />
            <Button variant="primary" size="lg" onClick={copy}>{copied ? <><Check size={15} aria-hidden />Copied</> : <><Copy size={15} aria-hidden />Copy link</>}</Button>
          </div>
        ) : (
          <Button variant="primary" size="lg" className="mt-4" onClick={() => make.mutate()} disabled={make.isPending}><Link2 size={15} aria-hidden />{make.isPending ? "Creating…" : "Create share link"}</Button>
        )}
        {make.error && <p role="alert" className="mt-2 text-sm text-warn-ink">{make.error.message}</p>}
        <h3 className="mt-6 text-sm font-semibold">Your active links</h3>
        <ul className="mt-2 space-y-2">
          {list.isLoading && <li className="text-sm text-ink-2">Loading…</li>}
          {list.data?.length === 0 && <li className="text-sm text-ink-2">None yet. Links cannot be shown again after you close this, so remove and recreate one if you lose it.</li>}
          {list.data?.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-2.5 text-sm">
              <span><b>{s.name}</b><br /><span className="text-ink-2">Created {new Date(s.created_at).toLocaleDateString()}{s.expires_at ? ` · expires ${new Date(s.expires_at).toLocaleDateString()}` : ""}</span></span>
              <Button variant="secondary" size="sm" onClick={() => revoke.mutate(s.id)} disabled={revoke.isPending}>Remove</Button>
            </li>
          ))}
        </ul>
        {revoke.error && <p role="alert" className="mt-2 text-sm text-warn-ink">{revoke.error.message}</p>}
      </div>
    </div>
  );
}
