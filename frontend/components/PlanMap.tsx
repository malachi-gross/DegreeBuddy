"use client";
import { LifeBuoy, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { useSchool } from "@/app/providers";
import { beforeLabel, type Plan, type PlannedCourse } from "@/lib/plan";
import { follow, planRoutes, routeLanes, track } from "@/lib/routes";
import type { Issue, Slot } from "@/lib/types";
import { Button } from "@/components/ui";

const LANE = 58, ROW = 74, GUTTER = 64;                  // px: a lane when terms run across; a term and the label column when they run down
const pct = (n: number) => `${+n.toFixed(3)}%`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const canLeave = "rounded font-semibold underline underline-offset-4 hover:text-white focus-visible:outline-white";

/** The plan drawn by prerequisite: which courses lead to which. Read-only; courses are moved in the Terms view. */
export default function PlanMap({ plan, slots, needs, failed, onRetry, issues, onTerms, onSwap }: {
  plan: Plan; slots: Slot[]; needs?: Record<string, string[]>; failed: boolean; onRetry: () => void; issues: Issue[]; onTerms: () => void; onSwap?: (code: string) => void;
}) {
  const { school } = useSchool();
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const courses = useMemo(() => plan.courses.filter((c) => !c.placeholder), [plan.courses]);
  const map = useMemo(() => {
    if (!needs) return null;
    const by = (t: number) => courses.filter((c) => c.term === t);
    let cols: { term: number; label: string; courses: PlannedCourse[] }[] = [
      { term: -1, label: beforeLabel(school), courses: by(-1) },
      ...slots.filter((s) => !s.optional || by(s.ordinal).length > 0).map((s) => ({ term: s.ordinal, label: s.label, courses: by(s.ordinal) })),
    ];
    if (!cols[0].courses.length) cols = cols.slice(1);
    const terms = cols.map((c) => c.courses.map((x) => x.code)), routes = planRoutes(terms, needs), lanes = routeLanes(terms, routes);
    const chain = new Map([...lanes.keys()].map((c) => [c, { after: follow(routes, c), before: follow(routes, c, true) }]));
    const main = [...lanes.keys()].reduce<string | null>((a, b) => (a === null || chain.get(b)!.after.size > chain.get(a)!.after.size ? b : a), null);
    return { cols, routes, lanes, chain, main, n: Math.max(1, ...[...lanes.values()].map((l) => l + 1)), col: new Map(cols.flatMap((c, i) => c.courses.map((x) => [x.code, i] as const))) };
  }, [courses, needs, slots, school]);

  const shell = (body: React.ReactNode) => <section aria-label="Map of your plan" className="@container rounded-lg border-2 border-ink bg-deep text-white"><div className="p-4 @4xl:p-6">{body}</div></section>;
  if (!map) return shell(failed
    ? <div className="flex flex-wrap items-center gap-3"><p>The map could not load. Your plan is safe in the Terms view.</p><Button onClick={onRetry}>Try again</Button></div>
    : <p role="status" className="py-16 text-center text-white/80">Drawing your map…</p>);

  const { cols, routes, lanes, chain, main, n, col } = map;
  const alone = cols.map((c) => c.courses.filter((x) => !lanes.has(x.code)));
  const code = over && lanes.has(over) ? over : picked && lanes.has(picked) ? picked : main;
  const at = courses.find((c) => c.code === code), after = code ? chain.get(code)!.after : new Set<string>(), before = code ? chain.get(code)!.before : new Set<string>();
  const bad = new Set(issues.filter((i) => i.severity === "error" && i.kind.startsWith("requisite")).map((i) => i.code));
  const next = [...after].sort((a, b) => col.get(a)! - col.get(b)!)[0];
  const where = (c: string): [number, number] => [col.get(c)!, lanes.get(c)!];
  const lit = (a: string, b: string) => (a === code || after.has(a)) && after.has(b) ? "after" : before.has(a) && (b === code || before.has(b)) ? "before" : null;

  const lines = (turned: boolean) => (
    <svg aria-hidden viewBox={turned ? `0 0 ${n * 100} ${cols.length * 100}` : `0 0 ${cols.length * 100} ${n * 100}`} preserveAspectRatio="none" fill="none" strokeLinecap="round"
      className={`absolute top-0 h-full ${turned ? "pm-down" : "pm-across left-0 w-full"}`} style={turned ? { left: GUTTER, width: `calc(100% - ${GUTTER}px)` } : undefined}>
      {/* the lit routes are drawn last, on top */}
      {routes.map(([a, b], i) => ({ a, b, i, on: lit(a, b) })).sort((x, y) => +!!x.on - +!!y.on).map(({ a, b, i, on }) => (
        <path key={`${a}>${b}`} d={track(where(a), where(b), ((i % 3) - 1) * 9, turned)} vectorEffect="non-scaling-stroke" strokeWidth={on ? 3.5 : 2} className={on === "after" ? "stroke-[#ffc94d]" : on === "before" ? "stroke-white" : "stroke-white/25"} />
      ))}
    </svg>
  );
  return shell(<>
    {at ? (
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 @4xl:min-h-24">
        <div aria-live="polite" className="min-w-0 max-w-[62ch]">
          <h2 className="font-display text-2xl font-bold leading-tight">{at.code} <span className="font-medium text-white/85">{at.title}</span></h2>
          <p className="mt-1.5 text-[15px] leading-snug text-white/85">
            {after.size ? <><b className="text-[#ffc94d]">{count(after.size, "later course builds", "later courses build")} on it.</b> The first is {next} in {cols[col.get(next)!].label}. </> : "No later course in your plan builds on it. "}
            {before.size ? <b className="text-white">{count(before.size, "earlier course leads", "earlier courses lead")} to it.</b> : null}
          </p>
          {bad.has(at.code) && <p className="mt-1.5 flex items-center gap-1.5 text-[15px] font-semibold text-[#ff9d8a]"><TriangleAlert size={15} aria-hidden className="shrink-0" /><span>Its prerequisites need a second look. <button type="button" onClick={onTerms} className={canLeave}>See why in Terms</button></span></p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px] text-white/85">
          <Link href={`/catalog/${encodeURIComponent(at.code)}`} className={canLeave}>Course details</Link>
          {onSwap && at.status === "planned" && at.term >= 0 && <button type="button" onClick={() => onSwap(at.code)} className={`inline-flex items-center gap-1.5 ${canLeave}`}><LifeBuoy size={15} aria-hidden />Can&apos;t get in?</button>}
        </div>
      </div>
    ) : <p className="max-w-[62ch] text-[15px] text-white/85">No course in your plan is a prerequisite for another one yet. Routes appear here as you add courses that build on each other.</p>}

    {at && (
      <div className="-mx-1 mt-4 overflow-x-auto px-1 pb-1">
        <div className="@4xl:min-w-(--min)" style={{ "--min": `${cols.length * 6.5}rem` } as CSSProperties}>
          <div className="pm-across mb-1"><div className="grid" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>{cols.map((c) => <p key={c.term} className="self-end px-1 text-center font-display text-[15px] font-bold leading-tight">{c.label}</p>)}</div></div>
          <div className="pm-field relative" style={{ "--h": `${n * LANE}px`, "--th": `${cols.length * ROW}px` } as CSSProperties}>
            {cols.map((c, i) => <p key={c.term} aria-hidden className="pm-down absolute left-0 -translate-y-1/2 pr-2 font-display text-[13px] font-bold leading-tight" style={{ top: i * ROW + ROW / 2, width: GUTTER }}>{c.label}</p>)}
            {lines(false)}{lines(true)}
            {cols.flatMap((c, i) => c.courses.filter((x) => lanes.has(x.code)).map((x) => {
              const lane = (lanes.get(x.code)! + .5) / n, me = x.code === code, look = me || after.has(x.code) ? "border-[#ffc94d] bg-[#ffc94d] text-[#12161f]" : before.has(x.code) ? "border-white bg-white text-[#12161f]"
                : `${bad.has(x.code) ? "border-[#ff9d8a]" : "border-white/35"} bg-[color-mix(in_srgb,var(--color-deep)_88%,white)] text-white/90 hover:border-white`;
              return (
                <button key={x.code} type="button" aria-pressed={me} aria-label={`${x.code}, ${x.title}, ${c.label}${bad.has(x.code) ? ", needs a second look" : ""}`} title={x.title}
                  onClick={() => { setPicked(x.code); setOver(null); }} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOver(x.code); }} onPointerLeave={() => setOver(null)}
                  style={{ "--x": pct(((i + .5) / cols.length) * 100), "--y": pct(lane * 100), "--tx": `calc(${GUTTER}px + (100% - ${GUTTER}px) * ${lane.toFixed(4)})`, "--ty": `${i * ROW + ROW / 2}px`, "--tw": `min(calc((100% - ${GUTTER}px) * ${(.92 / n).toFixed(4)}), 6.25rem)` } as CSSProperties}
                  className={`pm-stop flex items-center justify-center gap-1 rounded-full border-2 px-1 text-[11px] font-bold leading-[1.1] focus-visible:outline-white @4xl:text-[13px] ${look} ${me ? "ring-3 ring-white/70" : ""}`}>
                  {bad.has(x.code) && <TriangleAlert size={12} aria-hidden className={`shrink-0 max-sm:hidden ${me || after.has(x.code) || before.has(x.code) ? "text-[#a3260f]" : "text-[#ff9d8a]"}`} />}{x.code}
                </button>
              );
            }))}
          </div>
        </div>
      </div>
    )}

    {alone.some((a) => a.length > 0) && (
      <div className="mt-5 border-t border-white/25 pt-4">
        <h3 className="font-display text-lg font-bold">Not tied to another course in your plan</h3>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[14px]">
          {cols.flatMap((c, i) => alone[i].map((x) => <li key={x.code}><Link href={`/catalog/${encodeURIComponent(x.code)}`} title={`${x.title}, ${c.label}`} className="font-semibold text-white/85 hover:text-white hover:underline focus-visible:outline-white">{x.code}</Link></li>))}
        </ul>
      </div>
    )}
  </>);
}
