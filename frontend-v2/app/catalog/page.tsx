"use client";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSchool } from "../providers";
import { Button, PageHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";

const PAGE = 24;
const cr = (c: [number, number]) => (c[0] === c[1] ? `${c[0]}` : `${c[0]}–${c[1]}`);

export default function Catalog() {
  const { edition } = useSchool();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [subject, setSubject] = useState("");
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(0); }, 250); return () => clearTimeout(t); }, [text]);
  const res = useQuery({ queryKey: ["catalog", edition, q, page, subject], queryFn: () => api.courses(edition!, q, PAGE, page * PAGE, subject), enabled: edition != null, placeholderData: (p) => p });
  const subjects = useQuery({ queryKey: ["subjects", edition], queryFn: () => api.subjects(edition!), enabled: edition != null, staleTime: Infinity });
  const total = res.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <main className="mx-auto max-w-[1100px]">
      <PageHeader title="Course catalog" sub="Search every course by code, title or description. Open one to see its requisites." />
      <label className="sticky top-2 z-10 mb-4 flex items-center gap-3 rounded-full bg-white px-5 py-3.5 shadow-pop">
        <Search size={18} aria-hidden /><span className="sr-only">Search courses</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Try “COMP 210”, “statistics” or “Africa”" className="min-w-0 flex-1 bg-transparent text-base outline-none" />
        <label className="flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1.5 text-sm font-semibold"><span className="sr-only">Department</span>
          <select value={subject} onChange={(e) => { setSubject(e.target.value); setPage(0); }} className="max-w-32 bg-transparent">
            <option value="">All subjects</option>
            {subjects.data?.map((s) => <option key={s.subject} value={s.subject}>{s.subject} ({s.count})</option>)}
          </select>
        </label>
        <span className="hidden text-sm text-ink-2 sm:inline" aria-live="polite">{res.data ? `${total.toLocaleString()} course${total === 1 ? "" : "s"}` : ""}</span>
      </label>
      {res.error && <p role="alert" className="text-warn-ink">Could not load courses.</p>}
      {!res.data && <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-3xl" />)}</div>}
      {res.data && total === 0 && <p className="px-2 py-10 text-center text-ink-2">No courses match “{q}”.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {res.data?.items.map((c) => {
          const tags = Object.values(c.attributes).flat().slice(0, 3);
          return (
            <li key={c.code}>
              <Link href={`/catalog/${encodeURIComponent(c.code)}`} className="flex h-full flex-col gap-2 rounded-3xl bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-pop">
                <span className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-prog-1 px-3 py-1 text-sm font-bold">{c.code}</span>
                  <span className="text-sm text-ink-2">{cr(c.credits)} cr</span>
                </span>
                <span className="font-medium leading-snug">{c.title}</span>
                {tags.length > 0 && <span className="mt-auto flex flex-wrap gap-1.5">{tags.map((t) => <span key={t} className="rounded-full bg-gen px-2.5 py-0.5 text-xs font-semibold">{t}</span>)}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      {total > PAGE && (
        <div className="mt-6 flex items-center justify-between">
          <Button disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} aria-hidden />Previous</Button>
          <span className="text-sm text-ink-2">Page {page + 1} of {pages.toLocaleString()}</span>
          <Button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next<ChevronRight size={16} aria-hidden /></Button>
        </div>
      )}
    </main>
  );
}
