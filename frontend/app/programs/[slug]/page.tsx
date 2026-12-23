"use client";
import { useTitle } from "@/lib/useTitle";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { useSchool } from "../../providers";
import { ArrowLeft, Check, ExternalLink, Plus } from "lucide-react";
import { Button, Card, Skeleton } from "@/components/ui";
import { usePlan } from "@/lib/plan";
import { QuickAdd, useQuickAdd } from "@/components/AddToPlan";
import { api } from "@/lib/api";
import { TrustNote } from "@/components/audit/Trust";

export default function ProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { school, edition } = useSchool();
  const planApi = usePlan(school?.slug, edition);
  const { plan, toggleProgram } = planApi;
  const quick = useQuickAdd(planApi);
  const summary = useQuery({ queryKey: ["programs", edition], queryFn: () => api.programs(edition!), enabled: edition != null, staleTime: 10 * 60_000 });
  const q = useQuery({ queryKey: ["program", edition, slug], queryFn: () => api.program(edition!, slug), enabled: edition != null, retry: false });
  useTitle(q.data?.name ?? slug, school?.theme?.short_name ?? school?.name);
  if (q.error) return <main className="mx-auto max-w-3xl"><Card>Program not found. <Link href="/programs" className="font-semibold underline">Back to programs</Link></Card></main>;
  const p = q.data;
  if (!p) return <main className="mx-auto max-w-5xl space-y-4"><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-48 rounded-xl" /></main>;
  const hasRules = summary.data?.find((x) => x.slug === slug)?.has_rules ?? false;
  const sections = p.rules?.rules?.sections ?? [];
  const on = !!plan?.programs.includes(slug);
  return (
    <main className="mx-auto max-w-5xl space-y-4">
      <Link href="/programs" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-3 hover:underline"><ArrowLeft size={14} aria-hidden />Programs</Link>
      <Card className="overflow-hidden !p-0">
        <div className="flex flex-wrap items-start justify-between gap-3 bg-tint px-5 py-5 sm:px-7">
          <div>
            {p.kind && <p className="mb-1 text-xs font-bold uppercase tracking-wider text-ink-2">{p.kind.replace("_", " ")}</p>}
            <h1 className="text-3xl font-bold tracking-tight">{p.name}</h1>
            <a href={p.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-ink-2 underline">Official catalog page<ExternalLink size={13} aria-hidden /></a>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Button variant={on ? "primary" : "accent"} size="lg" disabled={!hasRules} onClick={() => toggleProgram(slug)} aria-pressed={on}>
              {on ? <><Check size={16} aria-hidden />Tracking</> : <><Plus size={16} aria-hidden />Track this program</>}
            </Button>
            {!hasRules && <span className="text-xs text-ink-2">Requirements not loaded yet</span>}
            {on && <Link href="/plan" className="text-sm font-semibold underline">See it on your plan</Link>}
          </div>
        </div>
        {sections.length > 0 && (
          <div className="px-5 py-4 sm:px-7">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-ink-2">What it requires</h2>
            <TrustNote trust={p.rules?.trust} className="mb-3" />
            <ol className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {sections.map((s, i) => <li key={i} className="flex gap-2"><span className="w-5 shrink-0 text-right font-bold text-ink-2">{i + 1}</span><span>{s.name}{s.optional ? <span className="text-ink-2"> (optional)</span> : null}</span></li>)}
            </ol>
          </div>
        )}
      </Card>
      {p.sample_plan?.length ? (
        <div className="flex flex-wrap items-end justify-between gap-2 px-1 pt-3">
          <div><h2 className="text-2xl font-bold">Sample plan</h2><p className="text-sm text-ink-2">The catalog’s suggested order. Use <b>Add</b> to drop a course into your own plan.</p></div>
          <span className="text-sm font-bold text-ink-2">{p.sample_plan.length} {p.sample_plan.every((x) => /year/i.test(x.term)) ? "years" : "terms"}</span>
        </div>
      ) : null}
      <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {p.sample_plan?.length ? p.sample_plan.map((t) => {
        const rows = t.items.filter((r) => r[0] && !r[0].startsWith("Note"));
        const total = t.term.match(/(\d+(?:\.\d+)?) Hours$/)?.[1];
        const nonSummer = p.sample_plan!.filter((x) => !/summer/i.test(x.term));
        const idx = nonSummer.indexOf(t);
        const suggest = idx >= 0 && !/year/i.test(t.term) ? quick.slots.filter((s) => !s.optional)[idx]?.ordinal : undefined;
        return (
          <section key={t.term} className="overflow-hidden rounded-xl border-2 border-ink bg-surface">
            <h3 className="flex items-baseline justify-between gap-2 border-b-2 border-ink bg-deep px-3.5 py-2 font-display text-lg font-bold text-white">
              <span>{t.term.replace(/ Hours$/, "").replace(/\s*\d+(\.\d+)?$/, "")}</span>{total && <span className="font-sans text-xs font-bold uppercase tracking-wide opacity-90">{total} cr</span>}
            </h3>
            <ul className="divide-y divide-ink/10 text-sm">
              {rows.map((r, i) => {
                const isHead = r[1] === "" && r.length === 2 && !/^\d/.test(r[r.length - 1]);
                if (isHead) return <li key={i} className="bg-tint px-3.5 py-1 text-xs font-bold uppercase tracking-wide text-ink-2">{r[0]}</li>;
                const m = r[0].match(/^([A-Z]{2,5}) (\d{3}[A-Z]?)$/);
                const credit = parseFloat(r[r.length - 1]);
                return (
                  <li key={i} className="flex items-center justify-between gap-2 px-3.5 py-2">
                    <span className="min-w-0"><b className="block">{r[0]}</b>{r.length > 2 && <span className="block text-xs text-ink-2">{r[1]}</span>}</span>
                    <span className="flex shrink-0 items-center gap-2"><span className="text-xs text-ink-2">{r.length > 2 ? r[r.length - 1] : r[1]}</span>
                      {m && credit > 0 && <QuickAdd ctx={quick} code={r[0]} title={r.length > 2 ? r[1] : r[0]} credits={credit} suggest={suggest} />}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      }) : <Card className="sm:col-span-2 xl:col-span-4"><p className="text-sm text-ink-2">The catalog does not publish a sample plan for this program.</p></Card>}
      </div>
    </main>
  );
}
