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
  const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return (
    <div role="dialog" aria-modal="true" aria-label="Share your plan" className="fixed inset-0 z-30 grid place-items-center bg-ink/40 p-4 print:hidden" onClick={onClose}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="max-h-[88vh] w-full max-w-lg overflow-auto rounded-xl border-2 border-ink bg-surface shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><Link2 size={18} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold leading-tight">Share your plan</h2>
            <p className="mt-0.5 text-sm text-ink-2">A read-only link anyone can open. No account needed to view.</p>
          </div>
          <button onClick={onClose} aria-label="Close" autoFocus className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>
        <div className="p-5">
          <ul className="space-y-1.5 text-sm text-ink-2">
            {["A snapshot of your plan as it is right now; later changes are not included", "Your email and name are never shown", "Expires after 90 days, and you can remove it any time"].map((t) => (
              <li key={t} className="flex items-start gap-2"><Check size={15} aria-hidden className="mt-0.5 shrink-0 text-ok" />{t}</li>
            ))}
          </ul>
          {url ? (
            <div className="mt-5">
              <label htmlFor="share-url" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-ink-2">Your link</label>
              <div className="flex gap-2">
                <input id="share-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-md border-2 border-ink bg-canvas px-3 py-2 text-sm" />
                <Button variant={copied ? "accent" : "primary"} onClick={copy} className="shrink-0">{copied ? <><Check size={15} aria-hidden />Copied</> : <><Copy size={15} aria-hidden />Copy</>}</Button>
              </div>
              <p role="status" className="mt-2 text-xs text-ink-2">{copied ? "Link copied to your clipboard." : "Copy it now: for your privacy the full link cannot be shown again."}</p>
            </div>
          ) : (
            <Button variant="primary" size="lg" className="mt-5 w-full" onClick={() => make.mutate()} disabled={make.isPending}><Link2 size={15} aria-hidden />{make.isPending ? "Creating…" : "Create share link"}</Button>
          )}
          {make.error && <p role="alert" className="mt-2 text-sm text-warn-ink">{make.error.message}</p>}
          <h3 className="mb-2 mt-7 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-ink-2">Active links {list.data && list.data.length > 0 && <span className="rounded bg-tint px-1.5 text-xs text-ink">{list.data.length}</span>}</h3>
          <ul className="space-y-2">
            {list.isLoading && <li className="text-sm text-ink-2">Loading…</li>}
            {list.data?.length === 0 && <li className="rounded-lg border-2 border-dashed border-ink/30 px-4 py-3 text-sm text-ink-2">No active links yet.</li>}
            {list.data?.map((sh) => (
              <li key={sh.id} className="flex items-center justify-between gap-3 rounded-lg border-2 border-ink/20 px-4 py-2.5 text-sm">
                <span className="min-w-0"><b className="block truncate">{sh.name}</b><span className="text-xs text-ink-2">Created {fmt(sh.created_at)}{sh.expires_at ? ` · expires ${fmt(sh.expires_at)}` : ""}</span></span>
                <Button variant="danger" size="sm" onClick={() => revoke.mutate(sh.id)} disabled={revoke.isPending}>Remove</Button>
              </li>
            ))}
          </ul>
          {revoke.error && <p role="alert" className="mt-2 text-sm text-warn-ink">{revoke.error.message}</p>}
        </div>
      </div>
    </div>
  );
}
