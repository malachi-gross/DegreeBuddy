"use client";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSchool } from "../providers";
import { Button, PageHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { usePlan } from "@/lib/plan";

const label = (k: string) => k.replace("_", " ");

export default function Programs() {
  const { school, edition } = useSchool();
  const { plan, toggleProgram } = usePlan(school?.slug, edition);
  const [kind, setKind] = useState("major");
  const [text, setText] = useState("");
  const [onlyAudit, setOnlyAudit] = useState(true);
  const res = useQuery({ queryKey: ["programs", edition], queryFn: () => api.programs(edition!), enabled: edition != null, staleTime: 10 * 60_000 });
  const all = res.data ?? [];
  const kinds = Array.from(new Set(all.map((p) => p.kind ?? "other")));
  const inKind = all.filter((p) => (p.kind ?? "other") === kind);
  const list = inKind.filter((p) => (!onlyAudit || p.has_rules) && p.name.toLowerCase().includes(text.toLowerCase()));
  const hidden = inKind.filter((p) => !p.has_rules && p.name.toLowerCase().includes(text.toLowerCase())).length;
  const count = (k: string) => all.filter((p) => (p.kind ?? "other") === k && (!onlyAudit || p.has_rules)).length;
  return (
    <main className="mx-auto max-w-[1100px]">
      <PageHeader title="Programs" sub="Track a major or minor and the plan page audits every requirement as you add courses." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Program type" className="flex flex-wrap gap-1 rounded-full bg-white p-1.5 shadow-card">
          {kinds.map((k) => <button key={k} role="tab" aria-selected={k === kind} onClick={() => setKind(k)} className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize transition-colors ${k === kind ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-canvas"}`}>{label(k)} <span className="opacity-60">{count(k)}</span></button>)}
        </div>
        <label className="flex min-w-48 flex-1 items-center gap-2 rounded-full bg-white px-4 py-2.5 shadow-card"><Search size={16} aria-hidden /><span className="sr-only">Filter programs</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter by name" className="min-w-0 flex-1 bg-transparent outline-none" /></label>
        <label className="flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold shadow-card"><input type="checkbox" checked={onlyAudit} onChange={(e) => setOnlyAudit(e.target.checked)} />Audit available</label>
      </div>
      {!res.data && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-28 rounded-3xl" />)}</div>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => {
          const on = plan?.programs.includes(p.slug);
          return (
            <li key={p.slug} className={`flex flex-col justify-between gap-3 rounded-3xl p-4 shadow-card ${on ? "bg-prog-1" : "bg-white"}`}>
              <Link href={`/programs/${p.slug}`} className="font-semibold leading-snug hover:underline">{p.name}</Link>
              <div className="flex items-center justify-between gap-2">
                {p.has_rules ? <span className="rounded-full bg-gen px-2.5 py-0.5 text-xs font-semibold">Audit available</span> : <span className="text-xs text-ink-2" title="Requirements have not been machine-read yet">Coming soon</span>}
                <Button size="md" variant={on ? "primary" : "ghost"} disabled={!p.has_rules} onClick={() => toggleProgram(p.slug)} aria-pressed={!!on}>
                  {on ? <><Check size={15} aria-hidden />Tracking</> : <><Plus size={15} aria-hidden />Track</>}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {res.data && list.length === 0 && <p className="px-2 py-10 text-center text-ink-2">No programs match.</p>}
      {onlyAudit && hidden > 0 && <p className="mt-4 text-center text-sm text-ink-2">{hidden} more {label(kind)} program{hidden > 1 ? "s" : ""} don’t have requirements loaded yet. <button className="font-semibold underline" onClick={() => setOnlyAudit(false)}>Show them</button></p>}
    </main>
  );
}
