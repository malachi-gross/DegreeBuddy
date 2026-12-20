"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { useSchool } from "../../providers";
import { Card } from "@/components/ui";
import { api } from "@/lib/api";

export default function ProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { edition } = useSchool();
  const q = useQuery({ queryKey: ["program", edition, slug], queryFn: () => api.program(edition!, slug), enabled: edition != null, retry: false });
  if (q.error) return <main className="mx-auto max-w-3xl"><Card>Program not found. <Link href="/programs" className="font-semibold underline">Back to programs</Link></Card></main>;
  const p = q.data;
  if (!p) return <p className="px-3 py-10 text-ink-2">Loading…</p>;
  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <Link href="/programs" className="text-sm font-semibold text-ink-3 hover:underline">← Programs</Link>
      <Card>
        <h1 className="text-3xl font-bold tracking-tight">{p.name}</h1>
        <a href={p.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-ink-2 underline">Official catalog page</a>
      </Card>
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
      )) : <Card><p className="text-sm text-ink-2">The catalog does not publish a sample plan for this program.</p></Card>}
    </main>
  );
}
