"use client";
import { tallyAudit, total } from "@/lib/audit";
import type { PlannedCourse } from "@/lib/plan";
import type { Audit, Slot } from "@/lib/types";
import { SegBar } from "@/components/audit/SegBar";

const n1 = (x: number) => String(Math.round(x * 10) / 10);
const STATUS: Record<PlannedCourse["status"], string> = { completed: "Done", in_progress: "In progress", planned: "Planned" };
const STATUS_LABEL: Record<string, string> = { satisfied: "Complete", partial: "In progress", unsatisfied: "Not started", unknown: "Not checked" };

interface Props {
  title: string;
  schoolName: string;
  catalogLabel?: string | null;
  entry: { season: string; year: number };
  courses: PlannedCourse[];
  slots: Slot[];                                  // the terms to draw (already trimmed)
  audits: Audit[];                                // the programs to list, with their completion
  names: Record<string, string>;
  beforeLabel: string;                            // "Credit before UNC"
  unit: string;
  degree?: number | null;
  sharedOn?: string;
}

/** The printed / exported page. Hidden on screen; the plan and shared-plan pages show it only when exporting. */
export default function PrintSheet({ title, schoolName, catalogLabel, entry, courses, slots, audits, names, beforeLabel, unit, degree, sharedOn }: Props) {
  const by = (t: number) => courses.filter((c) => c.term === t);
  const sum = (t: number) => by(t).reduce((x, c) => x + c.credits, 0);
  const totalCr = courses.reduce((x, c) => x + c.credits, 0);
  const done = courses.filter((c) => c.status === "completed").reduce((x, c) => x + c.credits, 0);
  const shown = slots.filter((s) => !s.optional || by(s.ordinal).length > 0);
  // one block per academic year: a new year starts when a term name repeats
  const years: Slot[][] = [];
  for (const sl of shown) { const last = years[years.length - 1]; if (last && !last.some((x) => x.name === sl.name)) last.push(sl); else years.push([sl]); }
  // years with nothing in them at the end are left out, with one line saying so
  while (years.length > 1 && years[years.length - 1].every((s) => by(s.ordinal).length === 0)) years.pop();
  const hiddenTerms = shown.length - years.flat().length;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

  const Term = ({ label, term }: { label: string; term: number }) => (
    <section aria-label={label} className="ps-term">
      <header><h3>{label}</h3><span>{sum(term)} {unit === "credits" ? "cr" : unit}</span></header>
      {by(term).length === 0 ? <p className="ps-empty">No courses</p> : (
        <ul>
          {by(term).map((c) => (
            <li key={c.code} data-status={c.status}>
              <div><b>{c.placeholder ? "Free elective" : c.code}</b><span>{c.status !== "planned" && <i>{STATUS[c.status]}</i>}{c.credits} {unit === "credits" ? "cr" : unit}</span></div>
              <p>{c.title}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="print-sheet hidden print:block">
      <header className="ps-head">
        <div>
          <p className="ps-kicker">{schoolName}{catalogLabel ? ` · ${catalogLabel} catalog` : ""}</p>
          <h1>{title}</h1>
          <p className="ps-sub">Starting {cap(entry.season)} {entry.year}{sharedOn ? ` · shared ${sharedOn}` : ""}</p>
        </div>
        <dl className="ps-stats">
          <div><dt>Planned</dt><dd>{totalCr}{degree ? ` / ${degree}` : ""} <small>{unit}</small></dd></div>
          <div><dt>Completed</dt><dd>{done} <small>{unit}</small></dd></div>
        </dl>
      </header>

      {audits.length > 0 && (
        <section aria-label="Degree progress" className="ps-progress">
          <h2>Degree progress</h2>
          <ul>
            {audits.map((a) => {
              const t = tallyAudit(a), tot = total(t), pc = tot ? Math.round((100 * (t.done + t.inprog + t.planned)) / tot) : 0, dn = tot ? Math.round((100 * t.done) / tot) : 0;
              return (
                <li key={a.slug}>
                  <div className="ps-prog-top"><b>{names[a.slug] ?? a.slug}</b><span>{a.trust === "low" ? "Not checked" : STATUS_LABEL[a.status] ?? a.status}</span></div>
                  {a.trust === "low" ? <p className="ps-empty">No reliable percentage: follow the official catalog page.</p> : <><div className="ps-prog-num"><strong>{pc}%</strong><span>planned or done · {dn}% done · {n1(t.done + t.inprog + t.planned)} of {n1(tot)} {unit}</span></div>
                  <SegBar t={t} label={`${names[a.slug] ?? a.slug} progress`} />
                  {a.trust !== "reviewed" && <p className="ps-empty">Requirements not yet checked by a person.</p>}</>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-label="Plan" className="ps-plan">
        <h2>Plan</h2>
        {by(-1).length > 0 && <div className="ps-year"><div className="ps-grid" style={{ gridTemplateColumns: "1fr" }}><Term label={beforeLabel} term={-1} /></div></div>}
        {years.map((yr, i) => (
          <div key={i} className="ps-year">
            <div className="ps-grid" style={{ gridTemplateColumns: `repeat(${yr.length}, minmax(0, 1fr))` }}>
              {yr.map((s) => <Term key={s.ordinal} label={s.label} term={s.ordinal} />)}
            </div>
          </div>
        ))}
        {hiddenTerms > 0 && <p className="ps-empty">{hiddenTerms} later term{hiddenTerms > 1 ? "s" : ""} with no courses planned yet.</p>}
      </section>
      <p className="ps-foot">Made with DegreeBuddy. Results come from the catalog and are not an official degree audit. Confirm with your advisor.</p>
    </div>
  );
}
