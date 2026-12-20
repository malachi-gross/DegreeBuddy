"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { useSchool } from "../providers";
import { api } from "@/lib/api";
import { usePlan } from "@/lib/plan";

export default function Programs() {
  const { school, edition } = useSchool();
  const { plan, toggleProgram } = usePlan(school?.slug, edition);
  const [kind, setKind] = useState("major");
  const [text, setText] = useState("");
  const res = useQuery({ queryKey: ["programs", edition], queryFn: () => api.programs(edition!), enabled: edition != null, staleTime: 10 * 60_000 });
  const kinds = Array.from(new Set((res.data ?? []).map((p) => p.kind ?? "other")));
  const list = (res.data ?? []).filter((p) => (p.kind ?? "other") === kind && p.name.toLowerCase().includes(text.toLowerCase()));
  return (
    <main className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-3xl font-bold tracking-tight">Programs</h1>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Program type" className="flex gap-1 rounded-full bg-white p-1.5">
          {kinds.map((k) => <button key={k} role="tab" aria-selected={k === kind} onClick={() => setKind(k)} className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize ${k === kind ? "bg-accent text-accent-ink" : "text-ink-2"}`}>{k.replace("_", " ")}</button>)}
        </div>
        <label className="flex-1"><span className="sr-only">Filter programs</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter by name" className="w-full rounded-full bg-white px-5 py-2.5 outline-none" /></label>
      </div>
      <ul className="space-y-2">
        {list.map((p) => {
          const on = plan?.programs.includes(p.slug);
          return (
            <li key={p.slug} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-5 py-3.5">
              <Link href={`/programs/${p.slug}`} className="font-medium hover:underline">{p.name}</Link>
              <span className="flex shrink-0 items-center gap-3">
                {!p.has_rules && <span className="text-xs text-ink-2" title="Requirements for this program have not been machine-read yet">no audit yet</span>}
                <button disabled={!p.has_rules} onClick={() => toggleProgram(p.slug)} aria-pressed={!!on}
                  className={`rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-40 ${on ? "bg-ink text-white" : "bg-canvas"}`}>{on ? "Tracking" : "Track"}</button>
              </span>
            </li>
          );
        })}
        {res.data && list.length === 0 && <li className="px-2 py-6 text-ink-2">No programs match.</li>}
      </ul>
    </main>
  );
}
