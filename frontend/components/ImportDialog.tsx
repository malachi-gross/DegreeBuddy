"use client";
import { Check, FileUp, FileText, Loader2, TriangleAlert, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSchool } from "@/app/providers";
import { api } from "@/lib/api";
import type { ImportFileNote, ImportResult, ImportRow, Slot } from "@/lib/types";
import { beforeLabel, type PlannedCourse } from "@/lib/plan";
import { Button } from "./ui";
import { useDialog } from "@/lib/useDialog";

type Status = "completed" | "in_progress" | "planned";
interface Item { row: ImportRow; edited: boolean; on: boolean; term: number; status: Status; code: string; title: string; credits: number; flags: string[]; matched: boolean }

const ACCEPT = ".xlsx,.csv,.tsv,.pdf,.docx,.txt,.md";
const FLAG_TEXT: Record<string, string> = {
  not_in_catalog: "Not in this catalog", requirement_heading: "Mentioned in a requirement, not a course you took",
  still_needed: "Listed as still needed",
  one_of_several: "One of several options",
  no_grade_or_term: "No grade or term, may just be a requirement",
  failed: "Failed", withdrawn: "Withdrawn", incomplete: "Incomplete", retaken: "Taken more than once",
  duplicate: "Already in your plan", earlier_term: "Before your plan starts", outside_plan: "Outside your plan's terms",
};
const STATUS_LABEL: Record<Status, string> = { completed: "Completed", in_progress: "In progress", planned: "Planned" };
const sel = "rounded-md border-2 border-ink bg-surface px-2 py-1.5 text-sm font-semibold";

const SEASON_ORDER: Record<string, number> = { winter: 0, spring: 1, summer: 2, fall: 3 };
const termKey = (season: string, year: number) => year * 10 + (SEASON_ORDER[season.toLowerCase()] ?? 0);

/** Place an imported row on the plan: its term if the plan has that term, else before college (if it came before the plan starts) or the default. */
function place(row: ImportRow, slots: Slot[], dflt: number): { term: number; flags: string[] } {
  if (row.credit_source) return { term: -1, flags: [] };      // transfer, AP and credit by exam always sit in the before-college band
  if (!row.term) return { term: dflt, flags: [] };
  const slot = slots.find((s) => s.label === row.term!.label);
  if (slot) return { term: slot.ordinal, flags: [] };
  const first = slots[0]?.label.split(" ");
  if (first && termKey(row.term.season, row.term.year) < termKey(first[0], +first[1])) {
    if (row.status === "planned" || row.status === "in_progress") return { term: dflt, flags: ["outside_plan"] };   // not finished yet: never file it as earned credit
    return { term: -1, flags: ["earlier_term"] };
  }
  return { term: dflt, flags: ["outside_plan"] };
}

/** Drop spreadsheets, degree audits, transcripts or text; review what we found; add the courses you want to the plan. */
export default function ImportDialog({ edition, slots, have, entry, startSeasons, canMoveStart, onMoveStart, onImport, onClose }: {
  edition: number; slots: Slot[]; have: Set<string>; entry: { year: number; season: string }; startSeasons: string[]; canMoveStart: boolean;
  onMoveStart: (e: { year: number; season: string }) => void; onImport: (cs: PlannedCourse[]) => void; onClose: () => void;
}) {
  const { school } = useSchool();
  const [items, setItems] = useState<Item[] | null>(null);
  const [notes, setNotes] = useState<ImportFileNote[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);
  const [dflt, setDflt] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useDialog(onClose, panel);

  const build = (res: ImportResult, d: number): Item[] => res.rows.map((row) => {
    const p = place(row, slots, d);
    const flags = [...row.flags, ...p.flags];
    const dup = row.match != null && have.has(row.match.code);
    if (dup) flags.push("duplicate");
    const status: Status = row.status === "completed" || row.status === "in_progress" || row.status === "planned" ? row.status : p.term < 0 ? "completed" : "planned";
    return { row, edited: false, on: row.include && !dup, term: p.term, status: p.term < 0 ? "completed" : status, code: row.code, title: row.match?.title ?? row.title ?? "", credits: row.match?.credits ?? row.credits ?? 3, flags, matched: row.match != null };
  });

  // when the plan's start term changes (see the banner below), put every course we placed ourselves where its term now is
  const slotKey = slots.map((x) => x.label).join("|");
  useEffect(() => {
    setItems((cur) => cur && cur.map((i) => {
      if (i.edited) return i;
      const p = place(i.row, slots, dflt);
      const flags = [...i.row.flags, ...p.flags, ...(i.flags.includes("duplicate") ? ["duplicate"] : [])];
      return { ...i, term: p.term, flags, status: p.term < 0 ? "completed" : i.row.status === "completed" || i.row.status === "in_progress" || i.row.status === "planned" ? i.row.status : "planned" };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotKey]);

  // courses that sit before the plan's first term: offer to start the plan where the student's record starts
  const earliest = items?.filter((i) => i.row.term && !i.row.credit_source && i.on).map((i) => i.row.term!).sort((a, b) => termKey(a.season, a.year) - termKey(b.season, b.year))[0];
  const first = slots[0]?.label.split(" ");
  const suggestStart = canMoveStart && earliest && first && startSeasons.includes(earliest.season) && termKey(earliest.season, earliest.year) < termKey(first[0], +first[1]) ? earliest : null;

  // an empty plan has nothing to lose: start it where the record starts, so every course lands in the term it was taken
  const [moved, setMoved] = useState<{ from: { year: number; season: string }; to: string } | null>(null);
  const autoOff = useRef(false);
  useEffect(() => {
    if (suggestStart && !autoOff.current) {
      autoOff.current = true;
      setMoved({ from: entry, to: suggestStart.label });
      onMoveStart({ year: suggestStart.year, season: suggestStart.season });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestStart?.label]);

  const run = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true); setError(null);
    try {
      const res = await api.importFiles(edition, files);
      setNotes(res.files);
      setItems(build(res, dflt));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not read that file."); }
    setBusy(false);
  };
  const onDrop = (e: React.DragEvent) => { e.preventDefault(); setOver(false); void run([...e.dataTransfer.files]); };
  const patch = (id: number, p: Partial<Item>) => setItems((cur) => cur && cur.map((i) => i.row.id === id ? { ...i, ...p } : i));
  const fixCode = async (it: Item, raw: string) => {
    const code = raw.trim().toUpperCase().replace(/\s+/g, " ");
    if (!code || code === it.code) return;
    try {
      const c = await api.course(edition, code);
      const dup = have.has(c.code);
      patch(it.row.id, { code: c.code, title: c.title, credits: c.credits[0], matched: true, on: !dup, flags: [...it.flags.filter((f) => f !== "not_in_catalog"), ...(dup ? ["duplicate"] : [])] });
    } catch { patch(it.row.id, { code }); }
  };

  const chosen = items?.filter((i) => i.on && i.matched) ?? [];
  const add = () => {
    onImport(chosen.map((i) => ({
      code: i.code, title: i.title, credits: i.credits, term: i.term, status: i.status,
      source: i.row.credit_source ?? (i.term < 0 ? "by_exam" : "resident"),
    } as PlannedCourse)));
    onClose();
  };
  const setAll = (on: boolean) => setItems((cur) => cur && cur.map((i) => i.matched && !i.flags.includes("duplicate") ? { ...i, on } : i));
  const ordered = items && [...items].sort((a, b) => Number(b.on) - Number(a.on) || Number(b.matched) - Number(a.matched));

  return (
    <div role="dialog" aria-modal="true" aria-label="Import courses" className="fixed inset-0 z-30 grid place-items-center bg-ink/40 p-4 print:hidden" onClick={onClose}>
      <div ref={panel} tabIndex={-1} className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border-2 border-ink bg-surface shadow-pop outline-none" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b-2 border-ink bg-tint px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface"><FileUp size={18} aria-hidden /></span>
          <div className="flex-1">
            <h2 className="text-xl font-bold leading-tight">Import courses</h2>
            <p className="mt-0.5 text-sm text-ink-2">{items ? "Check what we found, fix anything that looks off, then add it to your plan." : "Drop a degree audit, transcript or spreadsheet. We find the courses and you review them before anything is added."}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md border-2 border-transparent p-1.5 hover:border-ink hover:bg-surface"><X size={18} /></button>
        </div>

        <div className="flex-1 space-y-4 overflow-auto p-5">
          {!items && (
            <>
              <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}
                className={`flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-ink ${over ? "border-accent bg-tint" : "border-ink hover:bg-canvas"}`}>
                <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => { void run([...(e.target.files ?? [])]); e.target.value = ""; }} />
                {busy ? <Loader2 size={32} className="animate-spin" aria-hidden /> : <Upload size={32} aria-hidden />}
                <span className="font-display text-xl font-bold">{busy ? "Reading your file…" : "Drop files here, or click to choose"}</span>
                <span className="max-w-[46ch] text-sm text-ink-2">Degree audit or transcript PDFs, spreadsheets (.xlsx, .csv), Word documents or text files. Up to 5 files, 10 MB each.</span>
              </label>
              <p className="text-xs text-ink-2">Your files are read to find course codes and are not saved. A scanned PDF with no selectable text can’t be read.</p>
              {error && <p role="alert" className="flex items-start gap-2 rounded-lg border-2 border-part bg-warn-bg px-4 py-2.5 text-sm"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />{error}</p>}
              {notes.filter((n) => !n.ok || n.message).map((n) => <p key={n.name} role="alert" className="flex items-start gap-2 rounded-lg border-2 border-part bg-warn-bg px-4 py-2.5 text-sm"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" /><span><b>{n.name}:</b> {n.message}</span></p>)}
              {paste == null ? (
                <button onClick={() => setPaste("")} className="text-sm font-semibold underline underline-offset-2">Paste text instead</button>
              ) : (
                <div className="space-y-2">
                  <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={6} autoFocus aria-label="Pasted courses" placeholder={"Fall 2026\nCOMP 110  Intro to Programming\nMATH 231\n\nSpring 2027\nCOMP 210, MATH 232"} className="w-full rounded-md border-2 border-ink bg-canvas px-3 py-2 font-mono text-sm" />
                  <Button variant="primary" disabled={busy || !paste.trim()} onClick={() => void run([new File([paste], "pasted.txt", { type: "text/plain" })])}>Find courses</Button>
                </div>
              )}
            </>
          )}

          {items && ordered && (
            <div className="space-y-4">
              {notes.some((n) => !n.ok || n.message) && notes.filter((n) => !n.ok || n.message).map((n) => <p key={n.name} role="alert" className="flex items-start gap-2 rounded-lg border-2 border-part bg-warn-bg px-4 py-2.5 text-sm"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" /><span><b>{n.name}:</b> {n.message}</span></p>)}
              {items.length === 0 ? (
                <div className="rounded-lg border-2 border-ink px-4 py-6 text-center"><b>No courses found.</b><p className="mt-1 text-sm text-ink-2">Try the PDF or spreadsheet version, or paste the course codes.</p></div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                    <span className="flex items-center gap-2"><FileText size={16} aria-hidden /><b>{items.length} course{items.length === 1 ? "" : "s"} found</b> in {notes.filter((n) => n.ok).length} file{notes.filter((n) => n.ok).length === 1 ? "" : "s"}</span>
                    <span className="flex items-center gap-1.5 text-ink-2"><Check size={14} aria-hidden />{chosen.length} selected</span>
                    <span className="ml-auto flex gap-3"><button className="font-semibold underline underline-offset-2" onClick={() => setAll(true)}>Select all</button><button className="font-semibold underline underline-offset-2" onClick={() => setAll(false)}>Select none</button></span>
                  </div>
                  {moved && (
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-ink bg-tint px-4 py-3 text-sm">
                      <span className="min-w-0 flex-1">Your record starts in <b>{moved.to}</b>, so your plan now starts there and each course sits in the term you took it.</span>
                      <Button onClick={() => { onMoveStart(moved.from); setMoved(null); }}>Undo, keep {moved.from.season[0].toUpperCase() + moved.from.season.slice(1)} {moved.from.year}</Button>
                    </div>
                  )}
                  <label className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">Courses with no term go to</span>
                    <select className={sel} value={dflt} onChange={(e) => { const d = +e.target.value; setItems((cur) => cur && cur.map((i) => i.row.term && !i.flags.includes("outside_plan") ? i : { ...i, term: d, status: d < 0 ? "completed" : i.status })); setDflt(d); }}>
                      <option value={-1}>{beforeLabel(school)} (done)</option>{slots.map((s) => <option key={s.ordinal} value={s.ordinal}>{s.label}</option>)}
                    </select></label>
                  <ul className="divide-y-2 divide-ink/10 rounded-lg border-2 border-ink">
                    {ordered.map((i) => {
                      const dup = i.flags.includes("duplicate");
                      return (
                        <li key={i.row.id} className={`grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 px-3 py-2.5 sm:grid-cols-[auto_1fr_auto_auto] sm:items-center ${i.on ? "" : "bg-canvas"}`}>
                          <input type="checkbox" checked={i.on} disabled={!i.matched || dup} onChange={(e) => patch(i.row.id, { on: e.target.checked })} aria-label={`Add ${i.code}`} className="size-5 accent-[var(--color-accent)]" />
                          <div className="min-w-0">
                            {i.matched ? <div className="flex flex-wrap items-baseline gap-x-2"><b>{i.code}</b><span className="truncate text-sm text-ink-2">{i.title}</span>{i.row.grade && <span className="rounded bg-tint px-1.5 text-xs font-bold">{i.row.grade}</span>}</div> : (
                              <div className="flex flex-wrap items-center gap-2"><input defaultValue={i.code} aria-label={`Fix course code ${i.code}`} onBlur={(e) => void fixCode(i, e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="w-28 rounded-md border-2 border-ink bg-surface px-2 py-1 font-bold" /><span className="text-xs text-ink-2">type the right code</span></div>
                            )}
                            {i.flags.length > 0 && <div className="mt-1 flex flex-wrap gap-1.5">{i.flags.filter((f) => FLAG_TEXT[f]).map((f) => <span key={f} className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${f === "not_in_catalog" || f === "failed" || f === "withdrawn" ? "bg-warn-bg text-warn-ink" : "bg-tint text-ink-2"}`}>{FLAG_TEXT[f]}</span>)}</div>}
                          </div>
                          <div className="col-span-2 grid grid-cols-2 gap-2 sm:contents">
                          <select aria-label={`Term for ${i.code}`} className={sel} value={i.term} onChange={(e) => { const t = +e.target.value; patch(i.row.id, { edited: true, term: t, status: t < 0 ? "completed" : i.status === "completed" && i.term < 0 ? "planned" : i.status }); }}>
                            <option value={-1}>{beforeLabel(school)}</option>{slots.map((s) => <option key={s.ordinal} value={s.ordinal}>{s.label}</option>)}
                          </select>
                          <select aria-label={`Status for ${i.code}`} className={sel} value={i.status} disabled={i.term < 0} onChange={(e) => patch(i.row.id, { status: e.target.value as Status })}>
                            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                          </select>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" size="lg" onClick={add} disabled={!chosen.length}>Add {chosen.length} to my plan</Button>
                <button className="font-semibold underline underline-offset-2" onClick={() => { setItems(null); setNotes([]); setPaste(null); }}>Start over with different files</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
