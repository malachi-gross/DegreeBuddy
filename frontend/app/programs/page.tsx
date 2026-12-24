"use client";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSchool } from "../providers";
import { Button, PageHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { usePlan } from "@/lib/plan";
import { matchesProgram } from "@/lib/programSearch";
import type { ProgramSummary } from "@/lib/types";
import { Checkbox } from "@/components/controls";
import { useTitle } from "@/lib/useTitle";

const label = (k: string) => k.replace("_", " ");

/** Split a catalog program name into base title, degree and concentration, so related programs can be grouped on one card. */
function parseName(name: string) {
  const [head, ...rest] = name.split("–");
  const conc = rest.join("–").replace(/\s*Concentration$/i, "").trim() || null;
  let base = head.trim(), degree = "";
  const m = base.match(/,\s*Bachelor of [^(]+\(([A-Za-z.]+)\)$/) ?? base.match(/,\s*([A-Z][A-Za-z.]{1,10})$/) ?? base.match(/\s\(([A-Z]{2,4})\)$/);
  if (m) { degree = m[1]; base = base.slice(0, m.index).trim(); }
  base = base.replace(/\s+(Major|Minor)$/i, "");
  return { base, degree, conc };
}

function TrackButton({ p, on, toggle }: { p: ProgramSummary; on: boolean; toggle: (slug: string) => void }) {
  return (
    <Button size="md" variant={on ? "primary" : "ghost"} disabled={!p.has_rules} onClick={() => toggle(p.slug)} aria-pressed={on} aria-label={`${on ? "Stop tracking" : "Track"} ${p.name}`} className="min-h-9 [@media(pointer:coarse)]:min-h-11">
      {on ? <><Check size={15} aria-hidden />Tracking</> : <><Plus size={15} aria-hidden />Track</>}
    </Button>
  );
}

type Group = { key: string; base: string; degree: string; main?: ProgramSummary; concs: { p: ProgramSummary; name: string }[] };

/** One program card. Every card has the same layout (title, then one footer row), so rows line up whether or not the major has concentrations;
 *  the concentration list opens as a panel over the cards below, so opening it never moves the grid. */
function GroupCard({ g, text, tracked, toggle }: { g: Group; text: string; tracked: string[]; toggle: (slug: string) => void }) {
  const mainOn = !!g.main && tracked.includes(g.main.slug);
  const concOn = g.concs.some((c) => tracked.includes(c.p.slug));
  const [open, setOpen] = useState(!!text || concOn);
  return (
    <li onKeyDown={(e) => { if (e.key === "Escape" && open) setOpen(false); }} onBlur={(e) => { if (open && !text && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }} className={`relative flex flex-col gap-3 rounded-xl border-2 border-ink p-4 ${mainOn || concOn ? "bg-tint" : "bg-surface"} ${open && g.concs.length ? "z-20" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <Link href={`/programs/${(g.main ?? g.concs[0].p).slug}`} className="font-display text-lg font-bold leading-snug hover:underline">{g.base}</Link>
        {g.degree && <span className="shrink-0 rounded-md bg-deep px-2 py-0.5 text-xs font-bold text-white">{g.degree}</span>}
      </div>
      <div className="mt-auto flex min-h-11 items-center justify-between gap-2">
        {g.concs.length > 0
          ? <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-1 text-sm font-semibold text-ink-2 hover:text-ink">
              {open ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}{g.concs.length} concentration{g.concs.length > 1 ? "s" : ""}</button>
          : g.main && !g.main.has_rules ? <span className="text-xs text-ink-2" title="Requirements have not been machine-read yet">Coming soon</span>
          : g.main?.trust === "low" ? <span className="text-xs font-semibold text-warn-ink">Requirements uncertain</span> : <span />}
        {g.main && <TrackButton p={g.main} on={mainOn} toggle={toggle} />}
      </div>
      {open && g.concs.length > 0 && (
        <ul className="absolute inset-x-[-2px] top-full mt-1 divide-y divide-ink/10 rounded-xl border-2 border-ink bg-surface px-3 py-1 shadow-[5px_5px_0_var(--color-accent)]">
          {g.concs.map((c) => (
            <li key={c.p.slug} className="flex items-center justify-between gap-2 py-1.5">
              <Link href={`/programs/${c.p.slug}`} className="py-1 text-sm hover:underline">{c.name}</Link>
              <TrackButton p={c.p} on={tracked.includes(c.p.slug)} toggle={toggle} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function Programs() {
  const { school, edition } = useSchool();
  const { plan, toggleProgram } = usePlan(school?.slug, edition);
  useTitle("Majors & minors", school?.theme?.short_name ?? school?.name);
  const [kind, setKind] = useState("major");
  const [text, setText] = useState("");
  const [onlyAudit, setOnlyAudit] = useState(true);
  const res = useQuery({ queryKey: ["programs", edition], queryFn: () => api.programs(edition!), enabled: edition != null, staleTime: 10 * 60_000 });
  const all = res.data ?? [];
  const ORDER = ["major", "minor", "certificate", "concentration"];
  const kinds = Array.from(new Set(all.map((p) => p.kind ?? "other"))).sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  const inKind = all.filter((p) => (p.kind ?? "other") === kind);
  const list = inKind.filter((p) => (!onlyAudit || p.has_rules) && matchesProgram(p.name, text));
  const hidden = inKind.filter((p) => !p.has_rules && matchesProgram(p.name, text)).length;
  const groups = (() => {
    const map = new Map<string, { key: string; base: string; degree: string; main?: ProgramSummary; concs: { p: ProgramSummary; name: string }[] }>();
    for (const p of list) {
      const { base, degree, conc } = parseName(p.name);
      const key = `${base}|${degree}`;
      const g = map.get(key) ?? { key, base, degree, concs: [] };
      if (conc) g.concs.push({ p, name: conc }); else g.main = p;
      map.set(key, g);
    }
    return [...map.values()];
  })();
  const pinned = all.filter((p) => plan?.programs.includes(p.slug));
  const count = (k: string) => all.filter((p) => (p.kind ?? "other") === k && (!onlyAudit || p.has_rules)).length;
  return (
    <main className="mx-auto max-w-[1100px]">
      <PageHeader title="Programs" sub="Track a major or minor and the plan page audits every requirement as you add courses." />
      {pinned.length > 0 && (
        <section aria-label="Programs you are tracking" className="mb-4 rounded-xl border-2 border-ink bg-tint p-3">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-2">Tracking · {pinned.length}</h2>
          <ul className="flex flex-wrap gap-2">
            {pinned.map((p) => (
              <li key={p.slug} className="inline-flex items-center gap-1 rounded-md border-2 border-ink bg-surface pl-3">
                <Link href={`/programs/${p.slug}`} className="py-1.5 text-sm font-bold hover:underline">{p.name}</Link>
                <button type="button" onClick={() => toggleProgram(p.slug)} aria-label={`Stop tracking ${p.name}`} className="grid min-h-9 min-w-9 place-items-center rounded-r hover:bg-ink/10 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"><X size={14} aria-hidden /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="sticky top-2 z-10 -mx-2 mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-canvas/95 px-2 py-2 backdrop-blur">
        <div role="tablist" aria-label="Program type" className="flex flex-wrap gap-1 rounded-md bg-surface p-1.5 shadow-card">
          {kinds.map((k) => <button key={k} role="tab" aria-selected={k === kind} onClick={() => setKind(k)} className={`min-h-9 rounded-md px-4 py-1.5 text-sm font-semibold capitalize transition-colors ${k === kind ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-canvas"}`}>{label(k)} <span className="opacity-60">{count(k)}</span></button>)}
        </div>
        <label className="flex min-w-48 flex-1 items-center gap-2 rounded-md bg-surface px-4 py-2.5 shadow-card"><Search size={16} aria-hidden /><span className="sr-only">Filter programs</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter by name" className="min-w-0 flex-1 bg-transparent outline-none" /></label>
        <span className="rounded-lg bg-surface px-4 py-2 shadow-card"><Checkbox checked={onlyAudit} onChange={setOnlyAudit}>Audit available</Checkbox></span>
        <span className="text-sm text-ink-2" aria-live="polite">{res.data ? `${groups.length} ${label(kind)}${groups.length === 1 ? "" : "s"}` : ""}</span>
      </div>
      {!res.data && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-28 rounded-3xl" />)}</div>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => <GroupCard key={g.key} g={g} text={text} tracked={plan?.programs ?? []} toggle={toggleProgram} />)}
      </ul>
      {res.data && groups.length === 0 && <p className="px-2 py-10 text-center text-ink-2">No programs match.</p>}
      {onlyAudit && hidden > 0 && <p className="mt-4 text-center text-sm text-ink-2">{hidden} more {label(kind)} program{hidden > 1 ? "s" : ""} don’t have requirements loaded yet. <button className="font-semibold underline" onClick={() => setOnlyAudit(false)}>Show them</button></p>}
    </main>
  );
}
