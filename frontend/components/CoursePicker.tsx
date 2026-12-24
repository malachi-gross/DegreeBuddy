"use client";
import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSchool } from "@/app/providers";
import { api } from "@/lib/api";
import { beforeLabel, type PlannedCourse } from "@/lib/plan";
import type { PoolRequest, Slot } from "@/lib/types";
import { Select } from "@/components/controls";

export default function CoursePicker({ edition, term: initialTerm, slots, have, suggest, onPick, onClose }: {
  edition: number; term: number; slots: Slot[]; have: Set<string>; suggest?: PoolRequest; onPick: (c: PlannedCourse) => void; onClose: () => void;
}) {
  const { school } = useSchool();
  const [term, setTerm] = useState(initialTerm);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 250); return () => clearTimeout(t); }, [text]);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);

  const hide = Array.from(have);
  const search = useQuery({ queryKey: ["courses", edition, q], queryFn: () => api.courses(edition, q, 20), enabled: !suggest && q.length >= 2 });
  const pool = useQuery({ queryKey: ["pool", edition, suggest, q], queryFn: () => api.pool(edition, suggest!.include, suggest!.exclude, q, hide), enabled: !!suggest });
  const loading = suggest ? pool.isLoading : search.isLoading;
  const items = suggest ? pool.data?.items : search.data?.items;
  const unmatchable = pool.data?.unmatchable ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 p-4 pt-[8vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={suggest ? `Courses for ${suggest.title}` : "Add a course"} className="flex max-h-[80vh] w-full max-w-xl flex-col gap-3 rounded-xl bg-surface p-5 border-2 border-ink shadow-pop">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{suggest ? "Courses that count here" : "Add a course"}</h2>
            {suggest && <p className="text-sm text-ink-2">{suggest.title}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 hover:bg-canvas"><X size={18} /></button>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="flex min-w-0 flex-1 basis-56 items-center gap-2 rounded-md bg-canvas px-4 py-2.5">
            <Search size={16} aria-hidden /><span className="sr-only">Search courses</span>
            <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={suggest ? "Narrow by code or title" : "Search by code or title, e.g. COMP 210"} className="min-w-0 flex-1 bg-transparent outline-none" />
          </label>
          <Select label="Add to" prefix="Add to" value={term} onChange={setTerm} options={[{ value: -1, label: beforeLabel(school) }, ...slots.map((sl) => ({ value: sl.ordinal, label: sl.label }))]} />
        </div>
        {term < 0 && !suggest && <p className="text-sm text-ink-2">Search for the {school?.theme?.short_name ?? school?.name ?? "college"} course your credit counts as, not the exam. Your score report, transfer evaluation or transcript names it.</p>}
        <ul className="-mx-1 flex-1 overflow-y-auto px-1">
          {!suggest && q.length < 2 && <li className="px-2 py-6 text-center text-ink-2">Type at least two characters.</li>}
          {loading && <li className="px-2 py-6 text-center text-ink-2">Searching…</li>}
          {suggest && unmatchable.length > 0 && <li className="mb-2 rounded-2xl bg-prog-3/60 px-3 py-2 text-sm">Part of this requirement is set by approval or free text ({unmatchable.join("; ")}); those courses cannot be listed automatically.</li>}
          {items?.length === 0 && <li className="px-2 py-6 text-center text-ink-2">{suggest ? "Every course that counts here is already in your plan, or none could be matched." : `No courses match “${q}”.`}</li>}
          {items?.map((c) => (
            <li key={c.code}>
              <button disabled={have.has(c.code)} onClick={() => { onPick({ code: c.code, title: c.title, credits: c.credits[0], term, status: term < 0 ? "completed" : "planned", source: term < 0 ? "by_exam" : "resident" }); onClose(); }}
                className="flex w-full items-baseline justify-between gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-canvas disabled:opacity-50">
                <span><strong>{c.code}</strong> <span className="text-ink-3">{c.title}</span></span>
                <span className="shrink-0 text-xs text-ink-2">{have.has(c.code) ? "in plan" : `${c.credits[0]} cr`}</span>
              </button>
            </li>
          ))}
          {suggest && pool.data?.truncated && <li className="px-2 py-2 text-center text-xs text-ink-2">Showing the first {items?.length}. Type to narrow the list.</li>}
        </ul>
      </div>
    </div>
  );
}
