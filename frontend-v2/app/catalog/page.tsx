"use client";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSchool } from "../providers";
import { api } from "@/lib/api";

export default function Catalog() {
  const { edition } = useSchool();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(0); }, 250); return () => clearTimeout(t); }, [text]);
  const res = useQuery({ queryKey: ["catalog", edition, q, page], queryFn: () => api.courses(edition!, q, 25, page * 25), enabled: edition != null, placeholderData: (p) => p });
  const total = res.data?.total ?? 0;
  return (
    <main className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-3xl font-bold tracking-tight">Course catalog</h1>
      <label className="mb-4 flex items-center gap-2 rounded-full bg-white px-5 py-3">
        <Search size={18} aria-hidden /><span className="sr-only">Search courses</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by code, title or description" className="min-w-0 flex-1 bg-transparent outline-none" />
      </label>
      {res.error && <p role="alert" className="text-warn-ink">Could not load courses.</p>}
      <p className="mb-2 px-2 text-sm text-ink-2" aria-live="polite">{res.data ? `${total.toLocaleString()} course${total === 1 ? "" : "s"}` : "Loading…"}</p>
      <ul className="space-y-2">
        {res.data?.items.map((c) => (
          <li key={c.code}>
            <Link href={`/catalog/${encodeURIComponent(c.code)}`} className="flex items-baseline justify-between gap-3 rounded-2xl bg-white px-5 py-3.5 hover:bg-white/70">
              <span><strong>{c.code}</strong> <span className="text-ink-3">{c.title}</span></span>
              <span className="shrink-0 text-sm text-ink-2">{c.credits[0] === c.credits[1] ? c.credits[0] : `${c.credits[0]}–${c.credits[1]}`} cr</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-between">
        <button disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-full bg-white px-4 py-2 font-semibold disabled:opacity-40">Previous</button>
        <button disabled={(page + 1) * 25 >= total} onClick={() => setPage(page + 1)} className="rounded-full bg-white px-4 py-2 font-semibold disabled:opacity-40">Next</button>
      </div>
    </main>
  );
}
