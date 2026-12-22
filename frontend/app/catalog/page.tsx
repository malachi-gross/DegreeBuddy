"use client";
import { OfferingChip } from "@/components/OfferingTag";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSchool } from "../providers";
import { Button, PageHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { usePlan } from "@/lib/plan";
import { SearchSelect } from "@/components/controls";
import { useTitle } from "@/lib/useTitle";
import { QuickAdd, useQuickAdd } from "@/components/AddToPlan";

const PAGE = 24;
const cr = (c: [number, number]) => (c[0] === c[1] ? `${c[0]}` : `${c[0]}–${c[1]}`);

export default function Catalog() {
  const { school, edition } = useSchool();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [subject, setSubject] = useState<string[]>([]);
  const [level, setLevel] = useState(0);
  const [attr, setAttr] = useState<string[]>([]);
  const [ready, setReady] = useState(false);          // the address has been read: until then the list is not fetched with empty filters
  useTitle("Course catalog", school?.theme?.short_name ?? school?.name);
  // The search, filters and page live in the address, so Back, a reload or a shared link keeps them.
  useEffect(() => {
    const u = new URLSearchParams(window.location.search);
    setText(u.get("q") ?? ""); setQ((u.get("q") ?? "").trim()); setSubject(u.getAll("subject")); setLevel(Number(u.get("level")) || 0); setAttr(u.getAll("attr")); setPage(Math.max(0, (Number(u.get("page")) || 1) - 1));
    setReady(true);
  }, []);
  const firstRun = useRef(true);
  useEffect(() => {
    if (!ready) return;
    if (firstRun.current) { firstRun.current = false; return; }
    const u = new URLSearchParams();
    if (q) u.set("q", q); subject.forEach((x) => u.append("subject", x)); if (level) u.set("level", String(level)); attr.forEach((x) => u.append("attr", x)); if (page) u.set("page", String(page + 1));
    const qs = u.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [ready, q, subject, level, attr, page]);
  const quick = useQuickAdd(usePlan(school?.slug, edition));
  const toggle = (list: string[], v: string) => list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  const labelOf = (v: string) => school?.attribute_labels?.[v] ?? v;
  const tagKeys = school?.filter_attributes ?? [];
  useEffect(() => { if (!ready) return; const t = setTimeout(() => { if (text.trim() !== q) { setQ(text.trim()); setPage(0); } }, 250); return () => clearTimeout(t); }, [text, ready]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Where graduate-only courses start differs by school (UNC and Duke 700, NC State 600): one button per hundred below it, then a "Graduate" button for it and everything above
  const gradDigit = Math.max(2, Math.min(9, Math.floor((school?.graduate_from ?? 700) / 100)));
  const LEVELS: [number, string][] = [...Array.from({ length: gradDigit - 1 }, (_, i): [number, string] => [i + 1, `${(i + 1) * 100}s`]), [gradDigit, `Graduate (${gradDigit * 100}+)`]];
  const res = useQuery({ queryKey: ["catalog", edition, q, page, subject, level, attr], queryFn: () => api.courses(edition!, q, PAGE, page * PAGE, subject, level && level < gradDigit ? level : 0, attr, level >= gradDigit ? level : 0), enabled: edition != null && ready, placeholderData: (p) => p });
  const subjects = useQuery({ queryKey: ["subjects", edition], queryFn: () => api.subjects(edition!), enabled: edition != null, staleTime: Infinity });
  const attrs = useQuery({ queryKey: ["attributes", edition], queryFn: () => api.attributes(edition!), enabled: edition != null, staleTime: Infinity });
  const filtered = !!(subject.length || level || attr.length);
  const total = res.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <main className="mx-auto max-w-[1100px]">
      <PageHeader title="Course catalog" sub="Search every course by code, title or description. Open one to see its requisites." />
      <label className="sticky top-2 z-10 mb-4 flex items-center gap-3 rounded-md bg-surface px-5 py-3.5 shadow-pop">
        <Search size={18} aria-hidden /><span className="sr-only">Search courses</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Try “COMP 210”, “statistics” or “Africa”" className="min-w-0 flex-1 bg-transparent text-base outline-none" />

        <span className="hidden text-sm text-ink-2 sm:inline" aria-live="polite">{res.data ? `${total.toLocaleString()} course${total === 1 ? "" : "s"}` : ""}</span>
      </label>
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        <span className="text-sm font-semibold text-ink-2">Level</span>
        {LEVELS.map(([n, label]) => (
          <button key={n} type="button" aria-pressed={level === n} onClick={() => { setLevel(level === n ? 0 : n); setPage(0); }}
            className={`rounded-md border-2 border-ink px-3 py-1 text-sm font-semibold ${level === n ? "bg-deep text-white" : "bg-surface hover:bg-tint"}`}>{label}</button>
        ))}
        <SearchSelect label="Department" placeholder="Search departments (COMP, Biology…)" prefix="Department" className="max-w-full" value="" multi={{ values: subject, onClear: () => { setSubject([]); setPage(0); } }} allLabel="All subjects" onChange={(v) => { setSubject((l) => toggle(l, v)); setPage(0); }}
          options={[...(subjects.data ?? []).map((s) => ({ value: s.subject, label: `${s.subject} (${s.count})` }))]} />
        {(attrs.data?.length ?? 0) > 0 && (
          <SearchSelect label="Requirement it satisfies" placeholder="Search requirements" prefix="Counts toward" className="max-w-full sm:ml-2" value="" multi={{ values: attr, onClear: () => { setAttr([]); setPage(0); } }} allLabel="Anything" onChange={(v) => { setAttr((l) => toggle(l, v)); setPage(0); }}
            options={[...(attrs.data ?? []).map((a) => {
              // students know the abbreviation (FC-AESTH) better than the long name, so it is the main line and the full name sits under it as a subtitle; schools whose tags are already plain names show just the name
              const name = labelOf(a.value);
              return { value: a.value, label: `${a.value} (${a.count})`, hint: name === a.value ? undefined : name, short: a.value };
            })]} />
        )}
        {filtered && <button type="button" onClick={() => { setSubject([]); setLevel(0); setAttr([]); setPage(0); }} className="ml-auto inline-flex items-center gap-1 text-sm font-semibold underline"><X size={14} aria-hidden />Clear filters</button>}
      </div>
      {res.error && <p role="alert" className="text-warn-ink">Could not load courses.</p>}
      {!res.data && <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>}
      {res.data && total === 0 && <p className="px-2 py-10 text-center text-ink-2">{q ? <>No courses match “{q}”{filtered ? " with these filters" : ""}.</> : "No courses match these filters."}</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {res.data?.items.map((c) => {
          const tags = tagKeys.flatMap((k) => c.attributes[k] ?? []).slice(0, 3);
          return (
            <li key={c.code} className="relative flex h-full flex-col rounded-xl bg-surface shadow-card transition hover:-translate-y-0.5 hover:shadow-pop">
              <Link href={`/catalog/${encodeURIComponent(c.code)}`} className="flex flex-1 flex-col gap-2 p-4 pb-2">
                <span className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-prog-1 px-3 py-1 text-sm font-bold">{c.code}</span>
                  <span className="text-sm text-ink-2">{cr(c.credits)} cr</span>
                </span>
                <span className="font-medium leading-snug">{c.title}</span>
              </Link>
              <div className="flex items-end justify-between gap-2 px-4 pb-3">
                <span className="flex flex-wrap gap-1.5">{tags.map((t) => <span key={t} className="rounded-md bg-gen px-2.5 py-0.5 text-xs font-semibold">{labelOf(t)}</span>)}<OfferingChip offering={c.offering} /></span>
                <span className="ml-auto shrink-0"><QuickAdd ctx={quick} code={c.code} title={c.title} credits={c.credits[0]} /></span>
              </div>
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
