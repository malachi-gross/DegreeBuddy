"use client";
import { OfferingLine } from "@/components/OfferingTag";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { useSchool } from "../../providers";
import Requisites, { unitWord } from "@/components/Requisites";
import { ArrowLeft, ExternalLink } from "lucide-react";
import AddToPlan from "@/components/AddToPlan";
import { Card, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useTitle } from "@/lib/useTitle";

export default function CoursePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { school, edition } = useSchool();
  const decoded = decodeURIComponent(code);
  const q = useQuery({ queryKey: ["course", edition, decoded], queryFn: () => api.course(edition!, decoded), enabled: edition != null, retry: false });
  useTitle(q.data ? `${q.data.code} ${q.data.title}` : decoded, school?.theme?.short_name ?? school?.name);
  if (q.error) return <main className="mx-auto max-w-3xl"><Card><p>Course not found.</p><Link href="/catalog" className="font-semibold underline">Back to the catalog</Link></Card></main>;
  const c = q.data;
  if (!c) return <main className="mx-auto max-w-3xl space-y-4"><Skeleton className="h-48 rounded-xl" /><Skeleton className="h-32 rounded-xl" /></main>;
  const tags = (school?.filter_attributes ?? []).flatMap((k) => c.attributes[k] ?? []);
  const root = c.requisites?.rules.root;
  const unit = school?.calendar?.unit_label ?? "credits";
  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <Link href="/catalog" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-3 hover:underline"><ArrowLeft size={14} aria-hidden />Catalog</Link>
      <Card className="overflow-hidden !p-0">
        <div className="bg-prog-1 px-5 py-5 sm:px-7">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{c.code}</h1>
          <p className="mt-1 text-xl text-ink-3">{c.title}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
            <span className="rounded-md bg-surface/80 px-3 py-1">{c.credits[0] === c.credits[1] ? unitWord(c.credits[0], unit) : `${c.credits[0]}–${c.credits[1]} ${unit}`}</span>
            {c.grading && <span className="rounded-md bg-surface/80 px-3 py-1">{c.grading.replace(/\.$/, "")}</span>}
          </div>
          <OfferingLine offering={c.offering} />
          <div className="mt-4"><AddToPlan code={c.code} title={c.title} credits={c.credits[0]} /></div>
        </div>
        <div className="p-5 sm:px-7 sm:pb-7">
        {c.aliases.length > 0 && <p className="mt-1 text-sm text-ink-2">Also listed as {c.aliases.map((a) => a.code).join(", ")}</p>}
        <p className="mt-4 leading-relaxed">{c.description}</p>
        {tags.length > 0 && (
          <div className="mt-4"><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2">Counts toward</p>
            <div className="flex flex-wrap gap-2">{tags.map((t) => <span key={t} className="rounded-md bg-gen px-3 py-1 text-xs font-semibold">{school?.attribute_labels?.[t] ?? t}</span>)}</div></div>
        )}
        </div>
      </Card>
      <Card>
        <h2 className="mb-2 text-lg font-semibold">Requisites</h2>
        {c.requisites_text ? (
          <>
            {root ? <Requisites root={root} />
              : <p className="text-sm text-ink-2">{c.requisites ? "We couldn't read this requisite automatically. Use the catalog wording below." : "Not yet machine-read, so the planner can't check this course automatically."}</p>}
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-semibold text-ink-2 hover:text-ink">Catalog wording</summary>
              <p className="mt-2 rounded-2xl bg-canvas px-4 py-3">{c.requisites_text}</p>
            </details>
            {c.requisites && c.requisites.status !== "approved" && <p className="mt-2 text-xs text-ink-2">Read by software, not yet reviewed by a person ({c.requisites.confidence} confidence).</p>}
          </>
        ) : <p className="text-sm text-ink-2">No requisites listed.</p>}
      </Card>
      {c.repeat_rules && <Card><h2 className="mb-1 text-lg font-semibold">Repeat rules</h2><p className="text-sm">{c.repeat_rules}</p></Card>}
      <a href={c.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-ink-2 underline">Source: official catalog<ExternalLink size={13} aria-hidden /></a>
    </main>
  );
}
