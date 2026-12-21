"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { useSchool } from "../../providers";
import { ArrowLeft, Check, ExternalLink, Plus } from "lucide-react";
import { Button, Card, Skeleton } from "@/components/ui";
import { usePlan } from "@/lib/plan";
import { api } from "@/lib/api";

export default function ProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { school, edition } = useSchool();
  const { plan, toggleProgram } = usePlan(school?.slug, edition);
  const summary = useQuery({ queryKey: ["programs", edition], queryFn: () => api.programs(edition!), enabled: edition != null, staleTime: 10 * 60_000 });
  const q = useQuery({ queryKey: ["program", edition, slug], queryFn: () => api.program(edition!, slug), enabled: edition != null, retry: false });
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
            <ol className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {sections.map((s, i) => <li key={i} className="flex gap-2"><span className="w-5 shrink-0 text-right font-bold text-ink-2">{i + 1}</span><span>{s.name}{s.optional ? <span className="text-ink-2"> (optional)</span> : null}</span></li>)}
            </ol>
          </div>
        )}
      </Card>
      {p.sample_plan?.length ? <h2 className="px-2 pt-2 text-xl font-bold">Sample plan</h2> : null}
      <div className="grid items-start gap-4 md:grid-cols-2">
      {p.sample_plan?.length ? p.sample_plan.map((t) => (
        <Card key={t.term}>
          <h2 className="mb-2 text-lg font-semibold">{t.term.replace(/ Hours$/, "")}</h2>
          <ul className="space-y-1 text-sm">
            {t.items.filter((r) => r[0] && !r[0].startsWith("Note")).map((r, i) => (
              <li key={i} className={r[1] === "" && r.length === 2 && !/^\d/.test(r[r.length - 1]) ? "pt-2 font-semibold" : "flex justify-between gap-3"}>
                <span>{r[0]}{r.length > 2 ? ` · ${r[1]}` : ""}</span><span className="shrink-0 text-ink-2">{r.length > 2 ? r[r.length - 1] : r[1]}</span>
              </li>
            ))}
          </ul>
        </Card>
      )) : <Card className="md:col-span-2"><p className="text-sm text-ink-2">The catalog does not publish a sample plan for this program.</p></Card>}
      </div>
    </main>
  );
}
