"use client";
import { Check, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { shortName, type LandingSchool } from "@/lib/landing";

// What the planner does, shown on the open school's own checked sample plan: a map of which course leads to which, then two things to try.
// Every school's copy is in the page; CSS shows the open one ([data-for], see app/page.tsx). Routes and lanes come from landing.json.
type Props = { schools: LandingSchool[] };
type Course = { code: string; title: string; kind: number; term: number };
const planned = (s: LandingSchool): Course[] => s.terms.flatMap((t, term) => t.filter((c) => c[0]).map(([code, title, kind]) => ({ code, title, kind, term })));

/** Every course reachable from `code`, following the routes forward (what builds on it) or backward (what leads to it). */
function follow(routes: [string, string][], code: string, back = false) {
  const seen = new Set<string>(), todo = [code];
  while (todo.length) { const at = todo.pop()!; for (const r of routes) { const [a, b] = back ? [r[1], r[0]] : r; if (a === at && !seen.has(b)) { seen.add(b); todo.push(b); } } }
  return seen;
}

/** A route between two stations on a grid of 100-unit cells. A long one leaves its lane and runs between the lanes, so it never passes behind another station. */
function track(a: [number, number], b: [number, number], nudge: number, turned: boolean) {
  const p = (x: number, y: number) => (turned ? `${y} ${x}` : `${x} ${y}`);
  const x1 = a[0] * 100 + 50, y1 = a[1] * 100 + 50, x2 = b[0] * 100 + 50, y2 = b[1] * 100 + 50;
  const bend = (x: number, from: number, to: number) => `L${p(x - 18, from)}C${p(x + 2, from)} ${p(x - 2, to)} ${p(x + 18, to)}`;
  if (b[0] - a[0] === 1) return `M${p(x1, y1)}${bend(x1 + 50, y1, y2)}L${p(x2, y2)}`;
  const between = (Math.floor((a[1] + b[1]) / 2 - (a[1] === b[1] && a[1] > 0 ? 1 : 0)) + 1) * 100 + nudge;
  return `M${p(x1, y1)}${bend(x1 + 50, y1, between)}${bend(x2 - 50, between, y2)}L${p(x2, y2)}`;
}

function RouteMap({ s }: { s: LandingSchool }) {
  const { courses, down, up, start } = useMemo(() => {
    const courses = planned(s), down = new Map(courses.map((c) => [c.code, follow(s.routes, c.code)])), up = new Map(courses.map((c) => [c.code, follow(s.routes, c.code, true)]));
    return { courses, down, up, start: courses.reduce((a, b) => (down.get(b.code)!.size > down.get(a.code)!.size ? b : a)).code };
  }, [s]);
  const [code, setCode] = useState(start);
  const at = courses.find((c) => c.code === code)!, after = down.get(code)!, before = up.get(code)!;
  const lit = after.size ? after : before, lanes = Math.max(...Object.values(s.lanes)) + 1;
  const isLit = (c: string) => c === code || lit.has(c);
  const say = after.size ? [after.size, `later ${after.size === 1 ? "course builds" : "courses build"} on ${at.title}.`] : before.size ? [before.size, `earlier ${before.size === 1 ? "course leads" : "courses lead"} to ${at.title}.`] : [0, `courses depend on ${at.title}, so it is easy to move.`];
  const where = (c: string): [number, number] => [courses.find((x) => x.code === c)!.term, s.lanes[c]];
  const lines = (turned: boolean) => (
    <svg aria-hidden viewBox={turned ? `0 0 ${lanes * 100} 800` : `0 0 800 ${lanes * 100}`} preserveAspectRatio="none" className={`map-lines absolute inset-0 size-full ${turned ? "xl:hidden" : "hidden xl:block"}`} fill="none" strokeLinecap="round">
      {[false, true].map((top) => s.routes.map(([a, b], i) => (
        <path key={`${top}${a}${b}`} d={track(where(a), where(b), ((i % 3) - 1) * 9, turned)} vectorEffect="non-scaling-stroke"
          className={top ? "stroke-[#ffc94d] transition-opacity duration-300" : "stroke-white/25"} strokeWidth={(top ? 4 : 2.5) - (turned ? 1 : 0)}
          style={top ? { opacity: isLit(a) && isLit(b) ? 1 : 0, transitionDelay: isLit(a) && isLit(b) ? `${Math.abs((after.size ? where(a)[0] : where(b)[0]) - at.term) * 70}ms` : "0ms" } : undefined} />
      )))}
    </svg>
  );
  return (
    <>
      <div className="grid gap-x-12 gap-y-6 xl:grid-cols-[1fr_minmax(0,30rem)] xl:items-end">
        <div>
          <h2 className="max-w-[16ch] text-balance text-4xl font-bold leading-[1.05] sm:text-6xl">See what every course unlocks</h2>
          <p className="mt-4 max-w-[54ch] text-base text-white/80 sm:text-lg">This is the {shortName(s)} plan above, drawn by prerequisite. Auto-plan reads the same routes to put your terms in an order that works. Pick any course to follow it.</p>
        </div>
        <p aria-live="polite" className="flex min-h-24 items-center gap-4 sm:gap-5">
          <b className="font-display text-7xl leading-none lining-nums text-[#ffc94d] sm:text-8xl">{say[0]}</b>
          <span className="max-w-[20ch] font-display text-xl font-bold leading-snug sm:text-2xl">{say[1]}</span>
        </p>
      </div>
      <div className="map mt-8 sm:mt-10" style={{ "--lanes": lanes } as React.CSSProperties}>
        {s.terms.map((_, i) => <div key={i} className="map-term text-[13px] font-semibold leading-tight text-white/75" style={{ "--t": i } as React.CSSProperties}><b className="font-display text-[15px] text-white max-xl:block">Year {Math.floor(i / 2) + 1}</b> {i % 2 ? "spring" : "fall"}</div>)}
        <div className="map-field relative">
          {lines(false)}{lines(true)}
          {courses.map((c) => (
            <button key={c.code} type="button" aria-pressed={c.code === code} aria-label={`${c.code}, ${c.title}`} onClick={() => setCode(c.code)} onPointerEnter={(e) => { if (e.pointerType === "mouse") setCode(c.code); }}
              style={{ "--t": c.term, "--l": s.lanes[c.code], transitionDelay: isLit(c.code) ? `${Math.abs(c.term - at.term) * 70}ms` : "0ms" } as React.CSSProperties}
              className={`map-stop rounded-full border-2 text-[10.5px] font-bold leading-[1.1] transition-[background-color,color,border-color] duration-300 focus-visible:outline-white sm:text-[13px] ${isLit(c.code) ? "border-[#ffc94d] bg-[#ffc94d] text-[#12161f]" : "border-white/30 bg-[color-mix(in_srgb,var(--color-deep)_88%,white)] text-white/85"} ${c.code === code ? "ring-4 ring-white" : ""}`}>
              {c.code}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

const BLOCK = ["var(--color-deep)", "#a4560f", "#6246b8", "#59616f"];

function Requirements({ s }: { s: LandingSchool }) {
  const kind = useMemo(() => new Map(planned(s).map((c) => [c.code, c.kind])), [s]);
  const [out, setOut] = useState<string[]>(() => { const g = s.covers.find(([, cs]) => cs.length > 1 && cs.every((c) => kind.get(c) === 1)); return g ? [g[1].at(-1)!] : []; });
  const flip = (c: string) => setOut((o) => (o.includes(c) ? o.filter((x) => x !== c) : [...o, c]));
  const open = s.covers.filter(([, cs]) => cs.some((c) => out.includes(c))), done = s.covers.length - open.length;
  return (
    <div>
      <h3 className="text-3xl font-bold leading-tight sm:text-4xl">Take one out, see what opens up</h3>
      <p className="mt-3 max-w-[56ch] text-base text-ink-2 sm:text-lg">Every course is matched to the requirement it fills. Tap one to drop it from the plan, and tap again to put it back.</p>
      <div className="mt-6 flex items-center gap-4">
        <div aria-hidden className="flex h-3.5 flex-1 gap-[3px]">{s.covers.map(([name, cs]) => <i key={name} className={`flex-1 rounded-[3px] transition-colors duration-300 ${cs.some((c) => out.includes(c)) ? "bg-part" : "bg-ok"}`} />)}</div>
        <p aria-live="polite" className="shrink-0 text-[15px] font-bold tabular-nums">{done} of {s.covers.length} covered</p>
      </div>
      <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-4">
        {s.covers.map(([name, cs]) => {
          const short = cs.filter((c) => out.includes(c)).length;
          return (
            <li key={name}>
              <p className="mb-1.5 text-[13px] font-bold leading-snug">{name}{short > 0 && <span className="text-warn-ink">, {short} to fill</span>}</p>
              <div className="flex flex-wrap gap-1.5">{cs.map((c) => {
                const gone = out.includes(c);
                return (
                  <button key={c} type="button" aria-pressed={!gone} onClick={() => flip(c)} style={gone ? undefined : { background: BLOCK[kind.get(c) ?? 3] }}
                    className={`inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-md border-2 px-2.5 text-[13px] font-bold transition-[transform,background-color] duration-200 active:scale-95 ${gone ? "border-dashed border-part text-ink-2" : "border-transparent text-white hover:-translate-y-0.5 dark:border-white/20"}`}>
                    {gone && <Plus size={13} strokeWidth={3} aria-hidden />}{c}
                  </button>
                );
              })}</div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Backup({ s }: { s: LandingSchool }) {
  const { full, instead } = s.backup, [pick, setPick] = useState<string | null>(null);
  const all = planned(s), lost = all.find((c) => c.code === full)!, fills = s.covers.find(([, cs]) => cs.includes(full))?.[0] ?? "the same requirement";
  const swap = instead.find(([c]) => c === pick);
  return (
    <div>
      <h3 className="text-3xl font-bold leading-tight sm:text-4xl">Class full? Swap it</h3>
      <p className="mt-3 max-w-[48ch] text-base text-ink-2 sm:text-lg">Each backup fills the same requirement, so the rest of your plan stays put.</p>
      <div className="mt-6 overflow-hidden rounded-xl border-2 border-ink bg-surface">
        <p className="flex justify-between bg-[#14213d] px-4 py-2 font-display font-bold text-white">{lost.term % 2 ? "Spring" : "Fall"}, year {Math.floor(lost.term / 2) + 1}</p>
        <ul>{all.filter((c) => c.term === lost.term).map((c) => {
          const it = c.code === full;
          return (
            <li key={it ? `${c.code}${pick}` : c.code} className={`flex min-h-12 items-center gap-3 border-t border-ink/15 px-4 py-2 text-[15px] leading-snug first:border-t-0 ${it ? (swap ? "swap-in bg-gen" : "bg-bad-bg") : ""}`}>
              <span className="min-w-0 flex-1"><b className="whitespace-nowrap">{it && swap ? swap[0] : c.code}</b> <span className={it ? "" : "text-ink-2"}>{it && swap ? swap[1] : c.title}</span></span>
              {it && (swap ? <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold"><Check size={15} strokeWidth={3} aria-hidden />Fits</span> : <span className="shrink-0 -rotate-6 rounded border-[3px] border-warn-ink px-2 font-display text-lg font-bold leading-tight text-warn-ink">Full</span>)}
            </li>
          );
        })}</ul>
      </div>
      <p id={`${s.slug}-swap`} className="mb-2 mt-5 text-[15px] font-bold">Also counts for {/^[A-Z]{2}/.test(fills) ? fills : fills[0].toLowerCase() + fills.slice(1)}</p>
      <div role="group" aria-labelledby={`${s.slug}-swap`} className="grid gap-2">{instead.map(([c, t]) => (
        <button key={c} type="button" aria-pressed={c === pick} onClick={() => setPick(c === pick ? null : c)}
          className={`rounded-lg border-2 px-4 py-2.5 text-left text-[15px] leading-snug transition-[transform,background-color,color] duration-200 ${c === pick ? "border-ink bg-ink text-on-ink" : "border-ink bg-surface hover:translate-x-1"}`}>
          <b className="whitespace-nowrap">{c}</b> <span className={c === pick ? "" : "text-ink-2"}>{t}</span>
        </button>
      ))}</div>
    </div>
  );
}

export function LandingFeatures({ schools }: Props) {
  // The map draws itself once, when it is first scrolled into view (and again for each school as it is opened). Without JavaScript it is simply there.
  const box = useRef<HTMLDivElement>(null);
  const [draw, setDraw] = useState<"" | "map-wait" | "map-draw">("");
  useEffect(() => {
    const el = box.current;
    if (!el || el.getBoundingClientRect().top < window.innerHeight) return;
    setDraw("map-wait");
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setDraw("map-draw"); io.disconnect(); } }, { rootMargin: "0px 0px -35% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <section aria-label="What every course unlocks" ref={box} className={`${draw} bg-deep px-4 py-12 text-white transition-colors duration-500 sm:px-8 sm:py-20`}>
        <div className="mx-auto max-w-[1320px]">{schools.map((s) => <div key={s.slug} data-for={s.slug} className="hidden"><RouteMap s={s} /></div>)}</div>
      </section>
      <section aria-label="Try it" className="px-4 py-12 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-[1320px]">{schools.map((s) => <div key={s.slug} data-for={s.slug} className="hidden"><div className="grid gap-x-16 gap-y-14 lg:grid-cols-[1.5fr_1fr]"><Requirements s={s} /><Backup s={s} /></div></div>)}</div>
      </section>
    </>
  );
}
