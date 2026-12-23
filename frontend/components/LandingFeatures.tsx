"use client";
import { Pause, Play, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { shortName, shortUnit, termTotal, type LandingSchool } from "@/lib/landing";

// One stage, four features, one set of courses. The courses of the open school's checked sample plan stay on screen and move: from a loose pile into
// eight terms, onto a map of what leads to what, then under the requirement each one fills, then into a single term where a full class is swapped. Routes and lanes come from landing.json.
// Every school's stage is in the page; CSS shows the open one ([data-for], see app/page.tsx). Positions are worked out here, motion is in globals.css (.stage).
type Course = { code: string; title: string; kind: number; term: number };
type Spot = { x: string; y: string; w: string };                      // centre and width; percentages of the field, or pixels down it
type Place = { wide: Spot; tall: Spot };
type View = 0 | 1 | 2 | 3;
const VIEWS = ["Auto-plan", "Unlocks", "Requirements", "Full classes"], PLAN = 0, MAP = 1, BOARD = 2, SWAP = 3;
const SHOW_MS = 7000, H = 400, GUTTER = 56;                             // time on each feature while it plays by itself; field height on wide screens; the year labels on small ones
const planned = (s: LandingSchool): Course[] => s.terms.flatMap((t, term) => t.filter((c) => c[0]).map(([code, title, kind]) => ({ code, title, kind, term })));
const pct = (n: number) => `${+n.toFixed(3)}%`;
const lower = (t: string) => (/^[A-Z]{2}/.test(t) ? t : t[0].toLowerCase() + t.slice(1));

/** Every course reachable from `code`, following the routes forward (what builds on it) or backward (what leads to it). */
function follow(routes: [string, string][], code: string, back = false) {
  const seen = new Set<string>(), todo = [code];
  while (todo.length) { const at = todo.pop()!; for (const r of routes) { const [a, b] = back ? [r[1], r[0]] : r; if (a === at && !seen.has(b)) { seen.add(b); todo.push(b); } } }
  return seen;
}

/** A route between two stops on a grid of 100-unit cells. A long one leaves its lane and runs between the lanes, so it never passes behind another stop. */
function track(a: [number, number], b: [number, number], nudge: number, turned: boolean) {
  const p = (x: number, y: number) => (turned ? `${y} ${x}` : `${x} ${y}`);
  const x1 = a[0] * 100 + 50, y1 = a[1] * 100 + 50, x2 = b[0] * 100 + 50, y2 = b[1] * 100 + 50;
  const bend = (x: number, from: number, to: number) => `L${p(x - 18, from)}C${p(x + 2, from)} ${p(x - 2, to)} ${p(x + 18, to)}`;
  if (b[0] - a[0] === 1) return `M${p(x1, y1)}${bend(x1 + 50, y1, y2)}L${p(x2, y2)}`;
  const between = (Math.floor((a[1] + b[1]) / 2 - (a[1] === b[1] && a[1] > 0 ? 1 : 0)) + 1) * 100 + nudge;
  return `M${p(x1, y1)}${bend(x1 + 50, y1, between)}${bend(x2 - 50, between, y2)}L${p(x2, y2)}`;
}

/** Requirements packed into rows of cells, first row with room wins; one longer than a row takes rows of its own. */
function pack(groups: { name: string; codes: string[] }[], cols: number, least: number) {
  const rows: number[] = [], at = new Map<string, [col: number, row: number]>(), heads: { name: string; col: number; row: number; span: number; lines: [row: number, n: number][] }[] = [];
  for (const g of groups) {
    const n = g.codes.length, span = Math.min(cols, Math.max(least, n)), deep = Math.ceil(n / cols);
    let row = deep > 1 ? -1 : rows.findIndex((used) => used + span <= cols);
    if (row < 0) { row = rows.length; for (let i = 0; i < deep; i++) rows.push(i < deep - 1 ? cols : deep > 1 ? n - cols * (deep - 1) : 0); }
    const col = deep > 1 ? 0 : rows[row];
    if (deep === 1) rows[row] += span;
    g.codes.forEach((c, i) => at.set(c, [col + (i % cols), row + Math.floor(i / cols)]));
    heads.push({ name: g.name, col, row, span, lines: Array.from({ length: deep }, (_, i) => [row + i, Math.min(cols, n - i * cols)]) });
  }
  return { at, heads, rows: rows.length };
}

/** Where everything stands in each view. */
function layout(s: LandingSchool) {
  const courses = planned(s), byCode = new Map(courses.map((c) => [c.code, c])), lanes = Math.max(...Object.values(s.lanes)) + 1;
  const used = new Set(s.covers.flatMap(([, cs]) => cs)), spare = courses.filter((c) => !used.has(c.code)).map((c) => c.code);
  const groups = [...s.covers.map(([name, codes]) => ({ name, codes })), ...(spare.length ? [{ name: "Also in this plan", codes: spare }] : [])];
  const wide = pack(groups, 8, 1), tall = pack(groups, 4, 2), step = Math.min(100, H / wide.rows), top = (H - step * wide.rows) / 2, tallStep = 56;
  const full = byCode.get(s.backup.full)!, mates = courses.filter((c) => c.term === full.term), slot = mates.indexOf(full);
  const mate = (i: number): Place => ({ wide: { x: "20%", y: pct(((i + .5) / mates.length) * 100), w: "38%" }, tall: { x: "50%", y: `${i * 52 + 26}px`, w: "100%" } });
  const bench = (i: number): Place => ({ wide: { x: "79%", y: pct(((i + .5) / s.backup.instead.length) * 100), w: "42%" }, tall: { x: "50%", y: `${(mates.length + i) * 52 + 26 + 44}px`, w: "100%" } });
  const map = (c: Course): Place => {
    const lane = (s.lanes[c.code] + .5) / lanes;
    return { wide: { x: pct((c.term + .5) * 12.5), y: pct(lane * 100), w: "6.75rem" }, tall: { x: `calc(${GUTTER}px + (100% - ${GUTTER}px) * ${lane.toFixed(4)})`, y: `${c.term * 76 + 38}px`, w: `min(calc((100% - ${GUTTER}px) * ${(.92 / lanes).toFixed(4)}), 6.5rem)` } };
  };
  const board = (c: string): Place => {
    const [col, row] = wide.at.get(c)!, [tc, tr] = tall.at.get(c)!;
    return { wide: { x: pct((col + .5) * 12.5), y: `${top + (row + 1) * step - 22}px`, w: "6.75rem" }, tall: { x: pct((tc + .5) * 25), y: `${(tr + 1) * tallStep - 20}px`, w: "23%" } };
  };
  // Auto-plan: free electives take a place in their term too, so the credits add up
  const deep = Math.max(...s.terms.map((x) => x.length)), row = (H - 34) / deep, order = new Map(s.terms.flatMap((x) => x.map((c, j) => [c[0], j] as const)));
  const free = s.terms.flatMap((x, term) => x.flatMap((c, j) => (c[0] ? [] : [{ term, j }])));
  const seat = (term: number, j: number): Place => ({ wide: { x: pct((term + .5) * 12.5), y: `${(j + .5) * row + 4}px`, w: "6.75rem" }, tall: { x: `calc(${GUTTER}px + (100% - ${GUTTER}px) * ${((j + .5) / deep).toFixed(4)})`, y: `${term * 76 + 38}px`, w: `min(calc((100% - ${GUTTER}px) * ${(.92 / deep).toFixed(4)}), 6.5rem)` } });
  // the pile: scattered by fixed steps, not at random, so the server and the browser draw the same one
  const pile = (term: number, j: number): Place & { tilt: number } => {
    const all = 8 * deep, n = ((term * deep + j) * 17) % all, far = Math.sqrt((n + .5) / all), own = seat(term, j);
    // rounded, because browsers differ in the last digits of a cosine
    const a = Math.round(Math.cos(n * 2.4) * far * 100) / 100, b = Math.round(Math.sin(n * 2.4) * far * 100) / 100;
    return { wide: { ...own.wide, x: pct(50 + a * 29), y: pct(47 + b * 39) }, tall: { ...own.tall, x: `calc(${GUTTER}px + (100% - ${GUTTER}px) * ${(.5 + a * .4).toFixed(3)})`, y: `${300 + b * 210}px` }, tilt: ((n * 37) % 41) - 20 };
  };
  return { deep, order, free, seat, pile, courses, byCode, lanes, groups, wide, tall, step, top, tallStep, full, mates, slot, mate, bench, map, board, tallH: [8 * 76, 8 * 76, tall.rows * tallStep + 8, (mates.length + s.backup.instead.length) * 52 + 48] };
}

const place = (p: Place): CSSProperties => ({ "--x": p.wide.x, "--y": p.wide.y, "--w": p.wide.w, "--tx": p.tall.x, "--ty": p.tall.y, "--tw": p.tall.w }) as CSSProperties;
/** The three features' versions of one piece of the stage, on top of each other: it is always as tall as the tallest, so nothing below it jumps. */
const Stack = ({ view, children, className = "" }: { view: View; children: ReactNode[]; className?: string }) => <div className={`grid ${className}`}>{children.map((c, i) => <div key={i} inert={i !== view} className={`stage-layer [grid-area:1/1] ${i === view ? "is-on" : ""}`}>{c}</div>)}</div>;

const LOOK = {
  lit: "border-[#ffc94d] bg-[#ffc94d] text-[#12161f]",
  met: "border-[#8fe3b4] bg-[#8fe3b4] text-[#12161f]",
  open: "border-dashed border-[#ff9d8a] bg-deep text-[#ff9d8a]",
  full: "border-[#ff9d8a] bg-[#ff9d8a] text-[#12161f]",
  set: "border-white bg-white text-[#12161f]",
  plain: "border-white/30 bg-[color-mix(in_srgb,var(--color-deep)_88%,white)] text-white/85",
};

function Stage({ s, view, seen, touch }: { s: LandingSchool; view: View; seen: boolean; touch: () => void }) {
  const L = useMemo(() => layout(s), [s]);
  const { courses, byCode } = L;
  const chain = useMemo(() => new Map(courses.map((c) => [c.code, { after: follow(s.routes, c.code), before: follow(s.routes, c.code, true) }])), [courses, s]);
  const [code, setCode] = useState(() => courses.reduce((a, b) => (chain.get(b.code)!.after.size > chain.get(a.code)!.after.size ? b : a)).code);
  const demoOut = useMemo(() => { const g = s.covers.find(([, cs]) => cs.length > 1 && cs.every((c) => byCode.get(c)!.kind === 1)) ?? s.covers[0]; return g[1].at(-1)!; }, [s, byCode]);
  const [out, setOut] = useState<string[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [placed, setPlaced] = useState(8);                       // Auto-plan: how many terms are filled so far
  const [run, setRun] = useState(0);
  const demo = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (view !== PLAN || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPlaced(0);
    if (!seen) return;
    let n = 0, at: ReturnType<typeof setTimeout>;
    const step = () => { setPlaced(++n); if (n < 8) at = setTimeout(step, 380); };
    at = setTimeout(step, 1300);
    return () => { clearTimeout(at); setPlaced(8); };
  }, [view, seen, run]);
  // each feature shows itself once as it arrives: a course drops out, or a backup slides in. Touching anything cancels that.
  useEffect(() => {
    if (view === BOARD) { setOut([]); demo.current = setTimeout(() => setOut([demoOut]), 2400); }
    if (view === SWAP) { setPick(null); demo.current = setTimeout(() => setPick(s.backup.instead[0][0]), 2800); }
    return () => clearTimeout(demo.current);
  }, [view, demoOut, s]);

  const at = byCode.get(code)!, { after, before } = chain.get(code)!, lit = after.size ? after : before, isLit = (c: string) => c === code || lit.has(c);
  const where = (c: string): [number, number] => [byCode.get(c)!.term, s.lanes[c]];
  const open = s.covers.filter(([, cs]) => cs.some((c) => out.includes(c)));
  const spare = (c: string) => !s.covers.some(([, cs]) => cs.includes(c));
  const fills = s.covers.find(([, cs]) => cs.includes(L.full.code))![0], picked = s.backup.instead.findIndex(([c]) => c === pick);

  const act = (c: string) => {
    touch(); clearTimeout(demo.current);
    if (view === MAP) setCode(c);
    if (view === BOARD) setOut((o) => (o.includes(c) ? o.filter((x) => x !== c) : [...o, c]));
    if (view === SWAP) setPick(c === L.full.code || c === pick ? null : c);
  };
  const stop = (c: Course) => {
    if (view === PLAN) { const j = L.order.get(c.code)!, set = c.term < placed; return { p: set ? L.seat(c.term, j) : L.pile(c.term, j), look: set ? LOOK.set : LOOK.plain, off: false, live: false, wideText: false }; }
    if (view === MAP) return { p: L.map(c), look: isLit(c.code) ? LOOK.lit : LOOK.plain, off: false, live: true, wideText: false };
    if (view === BOARD) return { p: L.board(c.code), look: spare(c.code) ? LOOK.plain : out.includes(c.code) ? LOOK.open : LOOK.met, off: false, live: !spare(c.code), wideText: false };
    const i = L.mates.indexOf(c), isFull = c === L.full;
    if (i < 0) return { p: L.map(c), look: LOOK.plain, off: true, live: false, wideText: false };
    return { p: isFull && picked >= 0 ? L.bench(picked) : L.mate(i), look: isFull ? LOOK.full : LOOK.plain, off: false, live: isFull && picked >= 0, wideText: true };
  };
  const pill = "stop overflow-hidden border-2 font-bold focus-visible:outline-white";
  const body = (c: string, title: string, long: boolean, tag?: string) => long
    ? <span className="stop-long flex w-full items-center gap-2 px-4 text-left text-sm leading-tight sm:gap-3 sm:text-base"><b className="shrink-0">{c}</b><span className="line-clamp-2 min-w-0 flex-1 text-[13px] font-medium sm:text-[15px]">{title}</span>{tag && <span className="shrink-0 font-display text-base font-bold sm:text-lg">{tag}</span>}</span>
    : <span className="text-[10.5px] leading-[1.1] sm:text-[13px]">{c}</span>;

  const lines = (turned: boolean) => (
    <svg aria-hidden viewBox={turned ? `0 0 ${L.lanes * 100} 800` : `0 0 800 ${L.lanes * 100}`} preserveAspectRatio="none" fill="none" strokeLinecap="round" style={turned ? { left: GUTTER, width: `calc(100% - ${GUTTER}px)`, height: 608 } : undefined}
      className={`map-lines absolute top-0 ${turned ? "xl:hidden" : "left-0 hidden size-full xl:block"}`}>
      {[false, true].map((top) => s.routes.map(([a, b], i) => {
        const on = isLit(a) && isLit(b);
        return <path key={`${top}${a}${b}`} d={track(where(a), where(b), ((i % 3) - 1) * 9, turned)} vectorEffect="non-scaling-stroke" className={top ? "stroke-[#ffc94d] transition-opacity duration-300" : "stroke-white/25"} strokeWidth={(top ? 4 : 2.5) - (turned ? 1 : 0)}
          style={top ? { opacity: on ? 1 : 0, transitionDelay: on ? `${Math.abs((after.size ? where(a)[0] : where(b)[0]) - at.term) * 70}ms` : "0ms" } : undefined} />;
      }))}
    </svg>
  );
  const board = (tall: boolean) => (tall ? L.tall : L.wide).heads.map((h) => {
    const cols = tall ? 4 : 8, missing = s.covers.find(([n]) => n === h.name)?.[1].filter((c) => out.includes(c)).length ?? 0, extra = h.name === "Also in this plan";
    const y = (row: number) => (tall ? (row + 1) * L.tallStep - 20 : L.top + (row + 1) * L.step - 22);
    const tone = missing ? "bg-[#ff9d8a]" : "bg-[#8fe3b4]";
    return (
      <div key={h.name} className={tall ? "xl:hidden" : "hidden xl:block"}>
        <p className={`absolute flex items-end pr-2 text-[10.5px] font-semibold leading-[1.15] transition-colors duration-300 sm:text-xs ${missing ? "text-[#ff9d8a]" : "text-white/90"}`} style={{ left: `calc(${pct((h.col / cols) * 100)} + ${tall ? 4 : 28}px)`, width: `calc(${pct((h.span / cols) * 100)} - ${tall ? 4 : 28}px)`, height: 28, top: y(h.row) - 48 }}><span className={tall ? "truncate" : "line-clamp-2"}>{h.name}</span></p>
        {h.lines.map(([row, n]) => n > 1 && !extra && <i key={row} aria-hidden className={`absolute h-1 transition-colors duration-300 ${tone}`} style={{ left: pct(((h.col + .5) / cols) * 100), width: pct(((n - 1) / cols) * 100), top: y(row) - 2 }} />)}
      </div>
    );
  });
  const again = <button type="button" onClick={() => { touch(); setRun((n) => n + 1); }} className={`mt-1 flex items-center gap-1.5 rounded font-sans text-[15px] font-semibold text-white/80 underline underline-offset-4 transition-opacity duration-300 hover:text-white focus-visible:outline-white motion-reduce:hidden ${placed < 8 ? "opacity-0" : ""}`}><RotateCcw size={14} aria-hidden />Run it again</button>;
  const say: [ReactNode, ReactNode][] = [
    [s.terms.slice(0, placed).reduce((n, x) => n + termTotal(x), 0), <>{placed ? `${s.unit} in ${placed} ${placed === 1 ? "term" : "terms"}` : `${s.unit} planned so far`}{again}</>],
    after.size ? [after.size, `later ${after.size === 1 ? "course builds" : "courses build"} on ${at.title}.`] : before.size ? [before.size, `earlier ${before.size === 1 ? "course leads" : "courses lead"} to ${at.title}.`] : [0, `courses depend on ${at.title}, so it is easy to move.`],
    [s.covers.length - open.length, <>of {s.covers.length} requirements covered{open.length ? <>. <span className="text-[#ff9d8a]">{open[0][0]} is open{open.length > 1 ? ` and ${open.length - 1} more` : ""}.</span></> : "."}</>],
    picked < 0 ? [s.backup.instead.length, `backups also count for ${lower(fills)}.`] : [0, "other courses have to move."],
  ];
  const text: [string, string][] = [
    ["Turn a pile of courses into a plan", `Auto-plan puts prerequisites first and keeps each term to the load you choose. Then you can move anything. Shown here with the ${shortName(s)} sample plan.`],
    ["See what every course unlocks", `This is the ${shortName(s)} plan above, drawn by prerequisite. Auto-plan reads the same routes to put your terms in an order that works. Pick any course to follow it.`],
    ["Know what every course counts for", "Each course sits under the requirement it fills. Tap one to take it out and its requirement opens back up. Tap it again to put it back."],
    ["Swap a full class, keep the plan", "When a class fills up, you see the courses that fill the same requirement. Pick one and it takes the open spot."],
  ];
  const years = (key: string) => <div key={key} className="grid grid-cols-8 text-center text-[13px] font-semibold text-white/75">{s.terms.map((_, i) => <span key={i}><b className="font-display text-[15px] text-white">Year {Math.floor(i / 2) + 1}</b> {i % 2 ? "spring" : "fall"}</span>)}</div>;
  return (
    <>
      <div className="grid gap-x-12 gap-y-5 xl:grid-cols-[1fr_minmax(0,30rem)] xl:items-end">
        <Stack view={view}>{text.map(([h, p]) => <div key={h}><h2 className="text-balance text-4xl font-bold leading-[1.05] sm:text-5xl">{h}</h2><p className="mt-3 max-w-[66ch] text-base text-white/80 sm:text-lg">{p}</p></div>)}</Stack>
        <Stack view={view}>{say.map(([n, t], i) => <div key={i} aria-live={i === view && i !== PLAN ? "polite" : "off"} className="flex min-h-20 items-center gap-4 sm:gap-5"><b className={`font-display text-7xl leading-none lining-nums transition-colors duration-300 sm:text-8xl ${i === PLAN ? "text-white tabular-nums" : i === MAP ? "text-[#ffc94d]" : (i === BOARD && open.length) || (i === SWAP && picked < 0) ? "text-[#ff9d8a]" : "text-[#8fe3b4]"}`}>{n}</b><span className="max-w-[22ch] font-display text-xl font-bold leading-snug sm:text-2xl">{t}</span></div>)}</Stack>
      </div>
      <div className="mt-6 hidden h-6 xl:block"><Stack view={view}>{[
        years("p"), years("m"),
        <span key="r" />,
        <div key="s" className="relative font-display text-lg font-bold leading-none"><span className="absolute left-[1%]">{L.full.term % 2 ? "Spring" : "Fall"}, year {Math.floor(L.full.term / 2) + 1}</span><span className="absolute left-[58%]">Also counts for {lower(fills)}</span></div>,
      ]}</Stack></div>
      <div className="stage-field relative mt-2" style={{ "--th": `${L.tallH[view]}px`, "--h": `${H}px` } as CSSProperties}>
        <div aria-hidden className={`stage-layer absolute inset-0 hidden xl:block ${view === PLAN ? "is-on" : ""}`}>{s.terms.map((x, i) => (
          <div key={i} className={`absolute inset-y-0 flex items-end justify-center rounded-xl pb-2 text-[13px] font-semibold transition-colors duration-500 ${i < placed ? "bg-white/10 text-white/80" : "bg-white/[.04] text-transparent"}`} style={{ left: `calc(${pct(i * 12.5)} + 5px)`, width: "calc(12.5% - 10px)" }}>{termTotal(x)} {shortUnit(s)}</div>
        ))}</div>
        <div aria-hidden={view > MAP} className={`stage-layer absolute inset-0 ${view <= MAP ? "is-on" : ""}`}>
          {s.terms.map((_, i) => <p key={i} className="absolute left-0 -translate-y-1/2 text-[13px] font-semibold leading-tight text-white/75 xl:hidden" style={{ top: i * 76 + 38 }}><b className="block font-display text-[15px] text-white">Year {Math.floor(i / 2) + 1}</b>{i % 2 ? "spring" : "fall"}</p>)}
        </div>
        <div aria-hidden={view !== MAP} className={`stage-layer absolute inset-0 ${view === MAP ? "is-on" : ""}`}>{lines(false)}{lines(true)}</div>
        <div aria-hidden={view !== BOARD} className={`stage-layer absolute inset-0 ${view === BOARD ? "is-on" : ""}`}>{board(false)}{board(true)}</div>
        <div aria-hidden={view !== SWAP} className={`stage-layer absolute inset-0 ${view === SWAP ? "is-on" : ""}`}>
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" className="absolute inset-0 hidden size-full xl:block">{s.backup.instead.map(([c], i) => {
            const a = ((i + .5) / s.backup.instead.length) * 100, b = ((L.slot + .5) / L.mates.length) * 100, on = i === picked;
            return <path key={c} d={`M58 ${a}C48 ${a} 49 ${b} 39 ${b}`} vectorEffect="non-scaling-stroke" strokeWidth={on ? 4 : 2.5} className={`transition-[stroke] duration-500 ${on ? "stroke-[#8fe3b4]" : "stroke-white/30"}`} />;
          })}</svg>
          <p className="absolute font-display text-base font-bold xl:hidden" style={{ top: L.mates.length * 52 + 12 }}>Also counts for {lower(fills)}</p>
        </div>
        {courses.map((c) => {
          const { p, look, off, live, wideText } = stop(c), gone = view === BOARD && out.includes(c.code);
          return (
            <button key={c.code} type="button" tabIndex={live ? 0 : -1} aria-disabled={!live} aria-hidden={off} aria-label={`${c.code}, ${c.title}${view === SWAP && c === L.full ? ", full" : ""}`} aria-pressed={live ? (view === MAP ? c.code === code : view === BOARD ? !gone : undefined) : undefined}
              onClick={() => { if (live) act(c.code); }} onPointerEnter={(e) => { if (view === MAP && e.pointerType === "mouse") setCode(c.code); }}
              style={{ ...place(p), "--t": c.term, "--tilt": "tilt" in p ? `${p.tilt}deg` : "0deg", "--ripple": view === MAP && isLit(c.code) ? `${Math.abs(c.term - at.term) * 70}ms` : "0ms" } as CSSProperties}
              className={`${pill} ${look} ${off ? "is-off" : ""} ${live ? "" : "cursor-default"} ${view === MAP && c.code === code ? "ring-4 ring-white" : ""} ${(view === SWAP && c === L.full) || (view === PLAN && c.term < placed) ? "z-10" : ""}`}>
              {gone && <Plus size={13} strokeWidth={3} aria-hidden className="shrink-0 max-sm:hidden" />}{body(c.code, c.title, wideText, c === L.full ? "Full" : undefined)}
            </button>
          );
        })}
        {L.free.map(({ term, j }) => {
          const set = term < placed, p = set || view !== PLAN ? L.seat(term, j) : L.pile(term, j);
          return <span key={`${term}-${j}`} aria-hidden style={{ ...place(p), "--t": term, "--tilt": "tilt" in p ? `${p.tilt}deg` : "0deg", "--ripple": "0ms" } as CSSProperties} className={`${pill} border-dashed border-white/50 text-[10.5px] leading-[1.1] text-white/85 sm:text-[13px] ${view === PLAN ? "" : "is-off"} ${set ? "z-10" : ""}`}>Elective</span>;
        })}
        {s.backup.instead.map(([c, title], i) => (
          <button key={c} type="button" tabIndex={view === SWAP ? 0 : -1} aria-hidden={view !== SWAP} aria-pressed={i === picked} onClick={() => { if (view === SWAP) act(c); }} style={{ ...place(i === picked ? L.mate(L.slot) : L.bench(i)), "--t": i + 4, "--ripple": "0ms" } as CSSProperties}
            className={`${pill} ${i === picked ? `${LOOK.met} z-20` : "border-white bg-white text-[#12161f] hover:border-[#8fe3b4]"} ${view === SWAP ? "" : "is-off"}`}>{body(c, title, true, i === picked ? "Fits" : undefined)}</button>
        ))}
      </div>
    </>
  );
}

export function LandingFeatures({ schools }: { schools: LandingSchool[] }) {
  const box = useRef<HTMLElement>(null), tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [view, setView] = useState<View>(0);
  // "wait": not scrolled to yet. "play": moves to the next feature by itself. "still": the student took over, or it has shown all four.
  const [mode, setMode] = useState<"wait" | "play" | "still">("still");
  const [seen, setSeen] = useState(false);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!calm) setMode("wait");
    const io = new IntersectionObserver(([e]) => {
      setShown(e.isIntersecting);
      if (e.isIntersecting) { setSeen(true); setMode((m) => (m === "wait" ? "play" : m)); }
    }, { rootMargin: "0px 0px -35% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const playing = mode === "play" && shown;
  const next = useCallback(() => { if (view === SWAP) setMode("still"); setView(((view + 1) % 4) as View); }, [view]);
  const touch = () => setMode("still");
  const go = (i: number, focus = false) => { touch(); setView(((i + 4) % 4) as View); if (focus) tabs.current[(i + 4) % 4]?.focus(); };
  return (
    <section aria-label="What DegreeBuddy does" ref={box} className={`stage overflow-hidden bg-deep px-4 py-10 text-white transition-colors duration-500 sm:px-8 sm:py-12`}>
      <div className="mx-auto max-w-[1320px]">
        <div className="mb-7 flex items-start gap-3 sm:mb-8">
          <div role="tablist" aria-label="Features" className="grid flex-1 grid-cols-[1fr_.85fr_1.25fr_1fr] sm:grid-cols-4" onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(view + d, true); } }}>
            {VIEWS.map((name, i) => (
              <button key={name} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`feat-${i}`} aria-selected={i === view} aria-controls="feat-panel" tabIndex={i === view ? 0 : -1} onClick={() => go(i)}
                className={`group relative rounded-md pb-1 pr-1 pt-8 text-left font-display text-[12.5px] font-bold leading-tight transition-colors duration-300 focus-visible:outline-white sm:text-xl ${i === view ? "text-white" : "text-white/65 hover:text-white"}`}>
                <i aria-hidden className={`absolute left-3 top-[9px] h-1 rounded-full bg-white/25 ${i < 3 ? "right-[-12px]" : "right-0"}`} />
                {i === view && playing && <i aria-hidden key={`${view}`} onAnimationEnd={next} style={{ animationDuration: `${SHOW_MS}ms` }} className={`stage-timer absolute left-3 top-[9px] h-1 origin-left rounded-full bg-[#ffc94d] ${i < 3 ? "right-[-12px]" : "right-0"}`} />}
                <i aria-hidden className={`absolute left-0 top-0 size-[22px] rounded-full border-4 transition-colors duration-300 ${i === view ? "border-[#ffc94d] bg-deep" : "border-[color-mix(in_srgb,var(--color-deep)_60%,white)] bg-deep group-hover:border-white"}`} />
                {name}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setMode(playing ? "still" : "play")} aria-label={playing ? "Pause the tour" : "Play the tour"} className="relative -top-1.5 grid size-9 shrink-0 place-items-center rounded-full border-2 border-white/40 hover:border-white focus-visible:outline-white motion-reduce:hidden">{playing ? <Pause size={14} aria-hidden fill="currentColor" /> : <Play size={14} aria-hidden fill="currentColor" className="ml-0.5" />}</button>
        </div>
        <div role="tabpanel" id="feat-panel" aria-labelledby={`feat-${view}`}>{schools.map((s) => <div key={s.slug} data-for={s.slug} className="hidden"><Stage s={s} view={view} seen={seen} touch={touch} /></div>)}</div>
      </div>
    </section>
  );
}
