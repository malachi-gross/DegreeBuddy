"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CircleAlert, ExternalLink, Flag, Undo2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CourseRules, ProgramRules } from "@/components/admin/RuleView";
import { Select } from "@/components/controls";
import { Button, Card, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/auth";
import type { ReviewDetail, ReviewKind, ReviewRow } from "@/lib/types";
import { useTitle } from "@/lib/useTitle";

const SHOWN = 200;                      // rows drawn at once; search reaches the rest
const FILTERS = [{ value: "open", label: "To check" }, { value: "flagged", label: "Needs fixing" }, { value: "approved", label: "Checked" }, { value: "all", label: "Everything" }] as const;
type Show = (typeof FILTERS)[number]["value"];
const CONF = { low: 0, medium: 1, high: 2 } as Record<string, number>;
const KIND = { gen_ed: 0, major: 1, minor: 2, certificate: 3 } as Record<string, number>;
/** What to check first: gen-ed and majors for programs, and the rules the reader was least sure of for courses. */
const rank = (t: ReviewKind, r: ReviewRow) => (t === "program" ? (KIND[r.group ?? ""] ?? 4) * 10 : 0) + (CONF[r.confidence ?? "low"] ?? 0);
const said = (e: unknown) => (e instanceof ApiError ? e.message : "Could not reach the server. Try again.");

export default function AdminPage() {
  useTitle("Review");
  const me = useMe();
  if (me.isLoading) return <main className="p-8"><Skeleton className="h-40" /></main>;
  if (!me.data?.admin) {
    return (
      <main className="mx-auto max-w-md p-8"><Card>
        <h1 className="text-2xl font-bold">Catalog review</h1>
        <p className="mt-2">{me.data ? "This account can't review catalogs." : "Sign in with a reviewer account to continue."}</p>
        <div className="mt-4">{me.data ? <Button href="/plan">Back to DegreeBuddy</Button> : <Button variant="primary" href="/signin">Sign in</Button>}</div>
      </Card></main>
    );
  }
  return <Desk home={me.data.school.name} />;
}

function Desk({ home }: { home: string }) {
  const qc = useQueryClient();
  const eds = useQuery({ queryKey: ["review-editions"], queryFn: api.reviewEditions });
  const [picked, setPicked] = useState<number | null>(null);
  const live = eds.data?.filter((e) => e.status === "published") ?? [];
  const ed = picked ?? (live.find((e) => e.school === home) ?? live[0])?.id ?? eds.data?.[0]?.id ?? null;
  const [type, setType] = useState<ReviewKind>("program");
  const [show, setShow] = useState<Show>("open");
  const [q, setQ] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);        // text being written for "something's wrong"; null = closed
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const listKey = ["review-items", ed, type];
  const items = useQuery({ queryKey: listKey, queryFn: () => api.reviewItems(ed!, type), enabled: ed != null, staleTime: 60_000 });
  const rows = useMemo(() => {
    const want = q.trim().toLowerCase();
    return (items.data ?? []).filter((r) => (show === "all" || r.state === show) && (!want || `${r.key} ${r.name}`.toLowerCase().includes(want)))
      .sort((a, b) => rank(type, a) - rank(type, b) || (type === "program" ? a.name.localeCompare(b.name) : a.key.localeCompare(b.key)));
  }, [items.data, show, q, type]);
  const current = key ?? rows[0]?.key ?? null;
  const at = rows.findIndex((r) => r.key === current);
  const nextKey = rows[at + 1]?.key ?? (at > 0 ? rows[at - 1].key : null);
  const count = (s: string) => (items.data ?? []).filter((r) => r.state === s).length;

  const detail = useQuery({ queryKey: ["review-item", ed, type, current], queryFn: () => api.reviewItem(ed!, type, current!), enabled: ed != null && current != null, retry: false });
  const source = useQuery({ queryKey: ["review-source", ed, type, current], queryFn: () => api.reviewSource(ed!, type, current!), enabled: ed != null && current != null, retry: false, staleTime: 60 * 60_000 });
  const d = detail.data;
  const canApprove = !!d?.rule && d.state !== "approved" && !busy && !source.isLoading;      // no approving before the catalog page is up

  useEffect(() => {                       // have the next one ready while this one is being read
    if (ed == null || !nextKey || !source.isFetched) return;
    qc.prefetchQuery({ queryKey: ["review-item", ed, type, nextKey], queryFn: () => api.reviewItem(ed, type, nextKey), staleTime: 60_000 });
    qc.prefetchQuery({ queryKey: ["review-source", ed, type, nextKey], queryFn: () => api.reviewSource(ed, type, nextKey), staleTime: 60 * 60_000 });
  }, [qc, ed, type, nextKey, source.isFetched]);

  const open = (k: string | null) => { setKey(k); setNote(null); setError(null); };
  const reset = () => { open(null); setLast(null); setQ(""); };
  useEffect(() => { listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" }); }, [current]);

  async function decide(action: "approve" | "flag" | "undo") {
    if (!d || busy || ed == null) return;
    setBusy(true); setError(null);
    try {
      const done = await api.reviewVerdict(ed, { type, key: d.key, action, note: note ?? "", seen: d.seen });
      qc.setQueryData(["review-item", ed, type, d.key], done);
      qc.setQueryData<ReviewRow[]>(listKey, (all) => all?.map((r) => (r.key === d.key ? { ...r, state: done.state, reviewed_by: done.rule?.reviewed_by ?? null } : r)));
      setNote(null);
      if (action === "undo") { setLast(null); setKey(d.key); }
      else { setLast(`${action === "approve" ? "Approved" : "Flagged"} ${d.name}`); setKey(nextKey); }
    } catch (e) {
      setError(said(e));
      if (e instanceof ApiError && e.status === 409) detail.refetch();
    } finally { setBusy(false); }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, [role=combobox], [role=listbox]")) return;
      if (e.key === "a" && canApprove) decide("approve");
      else if (e.key === "f" && d) { e.preventDefault(); setNote(d.note); }
      else if (e.key === "j" && rows[at + 1]) open(rows[at + 1].key);
      else if (e.key === "k" && rows[at - 1]) open(rows[at - 1].key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const total = items.data?.length ?? 0;
  return (
    <main className="flex min-h-screen flex-col lg:h-screen">
      <header className="flex flex-wrap items-center gap-3 border-b-2 border-ink bg-surface px-4 py-2.5">
        <Link href="/plan" aria-label="Back to DegreeBuddy" className="rounded p-1 hover:bg-tint"><ArrowLeft size={18} /></Link>
        <h1 className="text-xl font-bold">Catalog review</h1>
        {eds.data && ed != null && <Select label="Catalog" value={ed} onChange={(v) => { setPicked(v); reset(); }}
          options={eds.data.map((e) => ({ value: e.id, label: `${e.short_name ?? e.school} ${e.label}`, hint: e.status === "published" ? "Live" : "Not published" }))} />}
        <div role="group" aria-label="What to review" className="flex overflow-hidden rounded-md border-2 border-ink">
          {(["program", "course"] as const).map((t) => <button key={t} aria-pressed={type === t} onClick={() => { setType(t); reset(); }} className={`px-3 py-1 text-sm font-bold ${type === t ? "bg-ink text-on-ink" : "bg-surface hover:bg-tint"}`}>{t === "program" ? "Programs" : "Courses"}</button>)}
        </div>
        <p className="text-sm sm:ml-auto"><b>{count("approved")}</b> of {total} checked{count("flagged") > 0 && <> · <b>{count("flagged")}</b> to fix</>}</p>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[260px_minmax(0,1fr)_minmax(0,1.15fr)]">
        <aside className="flex min-h-0 flex-col border-ink/20 max-lg:max-h-64 max-lg:border-b-2 lg:border-r-2">
          <div className="space-y-2 p-3">
            <input type="search" aria-label="Search" placeholder={type === "program" ? "Search programs" : "Search courses"} value={q} onChange={(e) => { setQ(e.target.value); open(null); }} className="w-full rounded-md border-2 border-ink bg-surface px-3 py-1.5 text-sm" />
            <Select label="Show" value={show} onChange={(v) => { setShow(v); open(null); }} options={[...FILTERS]} className="w-full justify-between" />
          </div>
          {items.error ? <p role="alert" className="p-3 text-sm text-warn-ink">{said(items.error)}</p> : items.isLoading ? <div className="space-y-2 p-3"><Skeleton className="h-8" /><Skeleton className="h-8" /></div> : (
            <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
              {rows.slice(0, Math.max(SHOWN, at + 20)).map((r) => (
                <li key={r.key}><button aria-current={r.key === current} onClick={() => open(r.key)} className={`flex w-full items-start gap-2 px-3 py-2 text-left text-sm ${r.key === current ? "bg-tint font-bold" : "hover:bg-canvas"}`}>
                  <span className="min-w-0 flex-1">{type === "course" ? <><b>{r.key}</b> {r.name}</> : r.name}
                    <span className="block text-xs font-normal text-ink-2">{[type === "program" && r.group?.replace("_", " "), !r.has_rule ? "no rules" : r.confidence !== "high" && `${r.confidence} confidence`].filter(Boolean).join(" · ")}</span></span>
                  {r.state === "approved" && <Check size={16} className="mt-0.5 shrink-0" aria-label="Checked" />}{r.state === "flagged" && <Flag size={15} className="mt-0.5 shrink-0" aria-label="Needs fixing" />}
                </button></li>
              ))}
              {rows.length > Math.max(SHOWN, at + 20) && <li className="p-3 text-xs text-ink-2">{rows.length - Math.max(SHOWN, at + 20)} more. Search to narrow the list.</li>}
              {!rows.length && <li className="p-3 text-sm text-ink-2">{show === "open" && !q ? "All checked." : "Nothing matches."}</li>}
            </ul>
          )}
        </aside>

        <section aria-label="What DegreeBuddy understood" className="flex min-h-0 min-w-0 flex-col border-ink/20 max-lg:border-b-2 lg:border-r-2">
          <div key={`${ed} ${type} ${current}`} className="min-h-0 flex-1 overflow-y-auto p-4">
            {detail.error ? <p role="alert" className="text-warn-ink">{said(detail.error)}</p> : !d ? current && <Skeleton className="h-60" /> : <Understood d={d} />}
          </div>
          {d && (
            <div className="space-y-2 border-t-2 border-ink bg-surface p-3 max-lg:sticky max-lg:bottom-0">
              {error && <p role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-warn-ink"><CircleAlert size={15} aria-hidden />{error}</p>}
              {note !== null ? (
                <form onSubmit={(e) => { e.preventDefault(); decide("flag"); }} className="space-y-2">
                  <label className="block text-sm font-bold">What is wrong?
                    <textarea autoFocus rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded-md border-2 border-ink bg-surface p-2 font-normal" /></label>
                  <div className="flex gap-2"><Button type="submit" variant="primary" disabled={busy || !note.trim()}>Save note</Button><Button type="button" variant="ghost" onClick={() => setNote(null)}>Cancel</Button></div>
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {d.state !== "approved" && <Button variant="accent" disabled={!canApprove} onClick={() => decide("approve")} title="Shortcut: A"><Check size={16} aria-hidden />Matches the catalog</Button>}
                  <Button disabled={busy} onClick={() => setNote(d.note)} title="Shortcut: F"><Flag size={15} aria-hidden />{d.state === "flagged" ? "Edit note" : "Something's wrong"}</Button>
                  {d.state !== "open" && <Button variant="ghost" disabled={busy} onClick={() => decide("undo")}><Undo2 size={15} aria-hidden />Undo</Button>}
                  <Button variant="ghost" disabled={!rows[at + 1]} onClick={() => open(rows[at + 1].key)} title="Shortcut: J">Skip</Button>
                  <span role="status" className="ml-auto text-xs text-ink-2">{last}</span>
                </div>
              )}
            </div>
          )}
        </section>

        <section aria-label="Catalog page" className="flex min-h-[70vh] min-w-0 flex-col lg:min-h-0">
          <div className="flex items-center justify-between gap-2 border-b-2 border-ink/20 px-4 py-2 text-sm"><b>School catalog</b>
            {d?.url && <a href={d.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">Open in a new tab<ExternalLink size={13} aria-hidden /></a>}</div>
          {source.error ? <p role="alert" className="p-4 text-sm text-warn-ink">Couldn&apos;t load the catalog page: {said(source.error)} <button onClick={() => source.refetch()} className="font-bold underline">Try again</button></p>
            : !source.data ? current && <div className="p-4"><Skeleton className="h-72" /></div>
            : source.data.html != null ? <>
                {!source.data.found && <p className="bg-warn-bg px-4 py-2 text-sm text-warn-ink">This course isn&apos;t on the page any more. Showing the whole page.</p>}
                <iframe key={current} title="Catalog page" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={source.data.html} className="min-h-0 w-full flex-1 bg-white" /></>
            : source.data.embed ? <iframe key={current} title="Catalog page" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" src={source.data.embed} className="min-h-0 w-full flex-1 bg-white" />
            : d?.course && <div className="space-y-3 overflow-y-auto p-4"><p className="rounded-md bg-warn-bg px-3 py-2 text-sm text-warn-ink">This school has no page for a single course. This is the catalog text we saved.</p>
                <h2 className="text-lg font-bold">{d.key}: {d.name}</h2><p>{d.course.description}</p>{d.course.requisites_text && <p><b>Requisites:</b> {d.course.requisites_text}</p>}</div>}
        </section>
      </div>
    </main>
  );
}

function Understood({ d }: { d: ReviewDetail }) {
  const c = d.course;
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-2xl font-bold">{d.type === "course" ? `${d.key}: ${d.name}` : d.name}</h2>
        <p className="mt-0.5 text-sm text-ink-2">{d.state === "approved" ? `Checked by ${d.rule?.reviewed_by} on ${new Date(d.rule!.updated_at).toLocaleDateString()}` : d.rule ? `Read with ${d.rule.confidence} confidence` : "No rules were read for this"}</p>
        {d.rule?.corrected && <p className="mt-0.5 text-sm text-ink-2">Includes corrections made after the page was read, such as required labs. Students get these rules.</p>}
        {d.state === "flagged" && <p className="mt-2 rounded-md bg-bad-bg px-3 py-2 text-sm text-warn-ink"><b>Needs fixing:</b> {d.note}</p>}
      </div>
      {c && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="font-bold">Credits</dt><dd>{c.credits[0] === c.credits[1] ? c.credits[0] : `${c.credits[0]} to ${c.credits[1]}`}</dd>
          {c.aliases.length > 0 && <><dt className="font-bold">Also</dt><dd>{c.aliases.map((a) => `${a.code} (${a.kind.replace("_", " ")})`).join(", ")}</dd></>}
          {c.grading && <><dt className="font-bold">Grading</dt><dd>{c.grading}</dd></>}
          {c.repeat_rules && <><dt className="font-bold">Repeats</dt><dd>{c.repeat_rules}</dd></>}
          {Object.entries(c.attributes).filter(([, v]) => v.length).map(([k, v]) => <div key={k} className="contents"><dt className="font-bold">{k.replace(/^[^.]*\./, "").replace(/_/g, " ")}</dt><dd>{v.join(", ")}</dd></div>)}
          <dt className="font-bold">Saved text</dt><dd>{c.requisites_text || "No requisites"}</dd>
        </dl>
      )}
      {d.rule && (d.type === "program" ? <ProgramRules rules={d.rule.rules} titles={d.titles} /> : <CourseRules rules={d.rule.rules} titles={d.titles} />)}
      {d.rule && <details className="text-xs"><summary className="cursor-pointer font-bold">Raw rule</summary><pre className="mt-2 overflow-x-auto rounded bg-canvas p-2">{JSON.stringify(d.rule.rules, null, 1)}</pre></details>}
    </div>
  );
}
