import { ArrowRight, Check, FileText, LifeBuoy, Search, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { kindColor, shortName, shortUnit, termTotal, type LandingSchool } from "@/lib/landing";

// The two sections under the schools. Each stands alone: delete its line in app/page.tsx to drop it.
// Every picture is drawn from the open school's checked sample plan; CSS shows the open school's copy ([data-for], see app/page.tsx).
type Props = { schools: LandingSchool[] };
const PerSchool = ({ schools, children }: Props & { children: (s: LandingSchool) => ReactNode }) => schools.map((s) => <div key={s.slug} data-for={s.slug} className="hidden">{children(s)}</div>);
const courses = (s: LandingSchool, ...terms: number[]) => terms.flatMap((i) => s.terms[i]).filter((c) => c[0]);
const Frame = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div aria-hidden className={`rounded-xl border-2 border-ink bg-surface p-4 ${className}`}>{children}</div>;

function Step({ n, title, text, children }: { n: number; title: string; text: string; children: ReactNode }) {
  return (
    <li className="grid content-start gap-4 lg:row-span-2 lg:grid-rows-subgrid">
      <div>
        <h3 className="flex items-baseline gap-3 text-2xl font-bold"><span className="text-ink-2">{n}.</span>{title}</h3>
        <p className="mt-1.5 max-w-[48ch] text-ink-2">{text}</p>
      </div>
      {children}
    </li>
  );
}

export function HowItWorks({ schools }: Props) {
  return (
    <section aria-labelledby="how-h" className="mx-auto max-w-[1224px] px-4 py-12 sm:px-8 sm:py-16">
      <h2 id="how-h" className="text-3xl font-bold sm:text-4xl">How it works</h2>
      <ol className="mt-8 grid gap-x-8 gap-y-10 lg:grid-cols-3">
        <Step n={1} title="Choose your major" text="Add a second major or a minor too. We load the requirements from your school’s catalog.">
          <Frame className="h-full"><PerSchool schools={schools}>{(s) => (
            <>
              <div className="flex items-center gap-2 rounded-md border-2 border-ink px-3 py-2 text-sm text-ink-2"><Search size={15} />Search {shortName(s)} majors</div>
              <div className="mt-2 flex items-center justify-between rounded-md bg-ink px-3 py-2 text-sm font-bold text-on-ink">{s.program}<Check size={15} /></div>
              <p className="mt-3 text-sm text-ink-2">{s.majors} majors at {shortName(s)}</p>
            </>
          )}</PerSchool></Frame>
        </Step>
        <Step n={2} title="Bring what you’ve taken" text="Drop in a transcript or paste a course list. Starting fresh? Skip this one.">
          <Frame className="h-full"><PerSchool schools={schools}>{(s) => (
            <>
              <div className="flex items-center gap-2 text-sm font-bold"><FileText size={16} />transcript.pdf</div>
              <ul className="mt-2.5 grid gap-1.5 text-sm">{courses(s, 0).slice(0, 4).map(([c, t]) => <li key={c} className="flex items-baseline gap-2"><Check size={14} strokeWidth={3} className="shrink-0 self-center text-ok" /><b className="whitespace-nowrap">{c}</b><span className="text-ink-2">{t}</span></li>)}</ul>
            </>
          )}</PerSchool></Frame>
        </Step>
        <Step n={3} title="See every term" text="Let Auto-plan fill in the rest, then move courses around until it fits your life.">
          <Frame className="h-full"><PerSchool schools={schools}>{(s) => (
            <div className="grid grid-cols-8 items-end gap-1.5">
              {s.terms.map((t, i) => (
                <div key={i} className="grid gap-1">
                  {t.map((c, j) => <i key={j} className="block h-4 rounded-[3px]" style={{ background: kindColor(c[2]) }} />)}
                  <span className="mt-1 text-center text-[11px] font-bold text-ink-2">{i % 2 ? "Sp" : "Fa"} {Math.floor(i / 2) + 1}</span>
                </div>
              ))}
            </div>
          )}</PerSchool></Frame>
        </Step>
      </ol>
    </section>
  );
}

function Row({ title, text, flip = false, children }: { title: string; text: string; flip?: boolean; children: ReactNode }) {
  return (
    <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-14">
      <div className={flip ? "lg:order-2" : ""}><h3 className="text-2xl font-bold sm:text-3xl">{title}</h3><p className="mt-3 max-w-[52ch] text-base text-ink-2 sm:text-lg">{text}</p></div>
      <div>{children}</div>
    </div>
  );
}

export function FeatureHighlights({ schools }: Props) {
  return (
    <section aria-labelledby="feat-h" className="border-t-2 border-ink bg-free px-4 py-12 sm:px-8 sm:py-16">
      <div className="mx-auto max-w-[1160px]">
        <h2 id="feat-h" className="text-3xl font-bold sm:text-4xl">What it does for you</h2>
        <div className="mt-10 grid gap-14 sm:gap-16">
          <Row title="Checks requirements as you plan" text="Each course is matched to the requirement it fills, so you can see what is covered and what is still missing before you register.">
            <Frame><PerSchool schools={schools}>{(s) => (
              <ul className="divide-y divide-ink/15 text-sm">{s.covers.slice(0, 5).map(([name, codes]) => (
                <li key={name} className="grid gap-x-4 gap-y-0.5 py-2 first:pt-0 last:pb-0 sm:grid-cols-[1fr_1.2fr]"><b className="flex gap-2"><Check size={15} strokeWidth={3} className="mt-0.5 shrink-0 text-ok" />{name}</b><span className="text-ink-2 max-sm:pl-6">{codes.slice(0, 5).map((c, i) => <span key={c}>{i > 0 && ", "}<span className="whitespace-nowrap">{c}</span></span>)}{codes.length > 5 ? ` and ${codes.length - 5} more` : ""}</span></li>
              ))}</ul>
            )}</PerSchool></Frame>
          </Row>
          <Row flip title="Fills in the terms for you" text="Auto-plan orders courses by prerequisite and keeps each term to the load you choose. Keep what you like and change the rest.">
            <Frame><PerSchool schools={schools}>{(s) => (
              <>
                <div className="flex flex-wrap gap-2 text-sm font-bold"><span className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-on-ink"><Sparkles size={14} />Auto-plan</span><span className="rounded-lg border-2 border-ink px-3 py-1">Balanced</span><span className="rounded-lg border-2 border-ink/35 px-3 py-1 text-ink-2">Lighter</span><span className="rounded-lg border-2 border-ink/35 px-3 py-1 text-ink-2">Fastest</span></div>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">{[2, 3].map((i) => (
                  <div key={i} className="overflow-hidden rounded-lg border-2 border-ink">
                    <div className="flex justify-between bg-[#14213d] px-2.5 py-1 text-sm font-bold text-white"><span className="font-display">{i % 2 ? "Spring" : "Fall"}, year 2</span><span className="text-xs opacity-85">{termTotal(s.terms[i])} {shortUnit(s)}</span></div>
                    <ul>{s.terms[i].map(([c, t, k], j) => <li key={j} className="border-t border-ink/15 px-2.5 py-1 text-[13px] first:border-t-0" style={{ borderLeft: `4px solid ${kindColor(k)}` }}><b className="whitespace-nowrap">{c}</b> <span className="text-ink-2">{t}</span></li>)}</ul>
                  </div>
                ))}</div>
              </>
            )}</PerSchool></Frame>
          </Row>
          <Row title="Has a backup when a class is full" text="On registration day, see which courses can take its place without breaking your plan.">
            <Frame><PerSchool schools={schools}>{(s) => (
              <>
                <p className="flex items-center gap-2 font-display text-lg font-bold"><LifeBuoy size={18} />{s.backup.full} is full</p>
                <ul className="mt-2.5 grid gap-2 text-sm">{s.backup.instead.map(([c, t]) => <li key={c} className="flex items-center justify-between gap-3 rounded-lg border-2 border-ink px-3 py-2"><span><b className="whitespace-nowrap">{c}</b> <span className="text-ink-2">{t}</span></span><ArrowRight size={15} className="shrink-0" /></li>)}</ul>
              </>
            )}</PerSchool></Frame>
          </Row>
        </div>
      </div>
    </section>
  );
}
