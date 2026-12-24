import type { ReactNode } from "react";

/* Shows a stored rule in plain words, for checking against the catalog. Nothing in the rule may be silently left out:
   fields without wording of their own are printed as they are (see Extra). */
type Obj = Record<string, unknown>;
const list = (v: unknown) => (Array.isArray(v) ? v : []) as string[];
const objs = (v: unknown) => (Array.isArray(v) ? v : []) as Obj[];
const range = (a: unknown, b: unknown, unit: string) => a != null && b != null ? (a === b ? `${a} ${unit}` : `${a} to ${b} ${unit}`) : a != null ? `at least ${a} ${unit}` : b != null ? `at most ${b} ${unit}` : null;
const empty = (v: unknown) => v == null || v === false || v === "" || (Array.isArray(v) && !v.length);

type Titles = Record<string, string>;
function Code({ c, titles }: { c: string; titles: Titles }) {
  const t = titles[c];
  return <span className={`mr-1 inline-block rounded border px-1.5 text-[13px] ${t ? "border-ink/25" : "border-bad bg-bad-tint"}`} title={t ?? "Not in this catalog"}><b>{c}</b>{!t && <span className="text-warn-ink"> not in catalog</span>}</span>;
}
const Codes = ({ codes, titles }: { codes: string[]; titles: Titles }) => <span className="leading-7">{codes.map((c) => <Code key={c} c={c} titles={titles} />)}</span>;

function Extra({ o, known }: { o: Obj; known: string[] }) {
  const rest = Object.entries(o).filter(([k, v]) => !known.includes(k) && !empty(v));
  return rest.length ? <p className="text-xs text-ink-2">{rest.map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ")}</p> : null;
}

/** Who a rule applies to, and other things attached to any part of it. */
const NOTES = ["note", "when", "exempt_if", "exclusive", "timing", "min_grade", "within_terms", "label", "id", "type"];
function Notes({ o }: { o: Obj }) {
  const when = o.when as Obj | null, ex = o.exempt_if as Obj | null;
  const out = [
    o.min_grade && `Grade ${o.min_grade} or better`,
    o.timing === "concurrent_ok" && "Same term is OK", o.timing === "concurrent_only" && "Must be the same term",
    when && `Only if: ${when.text} (${when.kind}${list(when.values).length ? `: ${list(when.values).join(", ")}` : ""})`,
    ex && `Exempt: ${ex.text} (${ex.kind}${list(ex.values).length ? `: ${list(ex.values).join(", ")}` : ""})`,
    o.within_terms != null && `Within the first ${o.within_terms} terms`, o.exclusive && "May not count anywhere else", o.note && `Note: ${o.note}`,
  ].filter(Boolean) as string[];
  return out.length ? <ul className="text-[13px] text-ink-2">{out.map((x) => <li key={x}>{x}</li>)}</ul> : null;
}

const FILTER = ["codes", "subjects", "level_min", "level_max", "attributes", "credits_min", "credits_max", "bundles", "suffixes", "overflow_from", "by_approval", "when", "any_course", "description"];
function Filter({ f, titles }: { f: Obj; titles: Titles }) {
  const words = [
    f.any_course && "any course", list(f.subjects).length && list(f.subjects).join(" or "),
    f.level_min != null ? `numbered ${f.level_min} ${f.level_max != null ? `to ${f.level_max}` : "or above"}` : f.level_max != null && `numbered ${f.level_max} or below`,
    list(f.attributes).length && `tagged ${list(f.attributes).map((a) => a.replace(/^[^:]*:/, "")).join(" or ")}`,
    list(f.suffixes).length && `ending in ${list(f.suffixes).join(" or ")}`,
    range(f.credits_min, f.credits_max, "credits each"), list(f.overflow_from).length && `extra courses from ${list(f.overflow_from).join(", ")}`,
    f.by_approval && "with approval",
  ].filter(Boolean).join(", ");
  return (
    <div>
      {words && <p className="font-semibold">{words}</p>}
      {list(f.codes).length > 0 && <Codes codes={list(f.codes)} titles={titles} />}
      {(f.bundles as string[][] | undefined)?.map((b, i) => <p key={i}>Together: <Codes codes={b} titles={titles} /></p>)}
      {!!f.description && <p className="text-[13px] italic">“{String(f.description)}”</p>}
      <Notes o={{ when: f.when }} /><Extra o={f} known={FILTER} />
    </div>
  );
}
function Limit({ s, titles }: { s: Obj; titles: Titles }) {
  return (
    <div className="mt-1 border-l-2 border-ink/25 pl-2 text-sm">
      <p>{[range(s.min_courses, s.max_courses, "courses"), range(s.min_credits, s.max_credits, "credits")].filter(Boolean).join(", ")} from:</p>
      {objs(s.where).map((f, i) => <Filter key={i} f={f} titles={titles} />)}
      {objs(s.exclude).length > 0 && <><p className="text-warn-ink">except:</p>{objs(s.exclude).map((f, i) => <Filter key={i} f={f} titles={titles} />)}</>}
    </div>
  );
}

export function Node({ n, titles }: { n: Obj; titles: Titles }): ReactNode {
  const label = n.label ? <p className="font-bold">{String(n.label)}</p> : null;
  if (n.type === "course") {
    const code = String(n.code), also = [...list(n.aliases).map((a) => `same as ${a}`), ...list(n.formerly).map((a) => `formerly ${a}`)];
    return <div>{label}<Code c={code} titles={titles} /> <span className="text-sm">{titles[code]}</span>{also.length > 0 && <span className="text-[13px] text-ink-2"> ({also.join(", ")})</span>}<Notes o={n} /><Extra o={n} known={[...NOTES, "code", "aliases", "formerly"]} /></div>;
  }
  if (n.type === "condition") return <div>{label}<p className="text-sm"><span className="mr-1 rounded bg-prog-3 px-1.5 text-xs font-bold">{String(n.kind).replace(/_/g, " ")}</span>{String(n.text)}{n.value != null && ` (${n.value})`}</p><Notes o={n} /></div>;
  if (n.type === "select") {
    const pool = n.pool as Obj;
    const amount = [range(n.min_courses, n.max_courses, n.min_courses === 1 && n.max_courses == null ? "course" : "courses"), range(n.min_credits, n.max_credits, "credits")].filter(Boolean).join(", ");
    return (
      <div className="space-y-1">{label}
        <p className="text-xs font-bold uppercase tracking-wide text-ink-2">Choose {amount} from</p>
        {objs(pool.include).map((f, i) => <Filter key={i} f={f} titles={titles} />)}
        {objs(pool.exclude).length > 0 && <div><p className="text-xs font-bold uppercase tracking-wide text-warn-ink">Except</p>{objs(pool.exclude).map((f, i) => <Filter key={i} f={f} titles={titles} />)}</div>}
        {objs(n.sub).map((s, i) => <Limit key={i} s={s} titles={titles} />)}
        <Notes o={n} /><Extra o={n} known={[...NOTES, "pool", "min_courses", "max_courses", "min_credits", "max_credits", "sub"]} />
      </div>
    );
  }
  const head = n.type === "any_of" ? "Any one of" : n.type === "n_of" ? `Any ${n.n} of` : n.distinct ? "All of, with a different course for each" : "All of";
  return (
    <div>{label}
      <p className="text-xs font-bold uppercase tracking-wide text-ink-2">{head}</p>
      <ul className="mt-1 space-y-1.5 border-l-2 border-ink/20 pl-3">{objs(n.children).map((c, i) => <li key={i}><Node n={c} titles={titles} /></li>)}</ul>
      <Notes o={n} /><Extra o={n} known={[...NOTES, "n", "children", "distinct"]} />
    </div>
  );
}

const Block = ({ title, warn, children }: { title: string; warn?: boolean; children: ReactNode }) => (
  <section className={`rounded-md border-2 p-3 ${warn ? "border-bad bg-bad-tint" : "border-ink/20"}`}><h3 className="mb-1.5 font-bold">{title}</h3>{children}</section>
);
const Lines = ({ items }: { items: string[] }) => <ul className="list-disc space-y-1 pl-5 text-sm">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
const credits = (c: unknown) => { const r = c as Obj | null; return r ? `${r.min}${r.max != null && r.max !== r.min ? ` to ${r.max}` : ""} credits` : null; };

/** Things the reader was unsure about come first: they are where mistakes are likeliest. */
function Doubts({ rules }: { rules: Obj }) {
  return (
    <>
      {list(rules.ambiguities).length > 0 && <Block title="Check these first" warn><Lines items={list(rules.ambiguities)} /></Block>}
      {!!rules.unparsed && <Block title="Text that was not understood" warn><p className="whitespace-pre-wrap text-sm">{String(rules.unparsed)}</p></Block>}
    </>
  );
}

export function ProgramRules({ rules, titles }: { rules: Obj; titles: Titles }) {
  return (
    <div className="space-y-3">
      <Doubts rules={rules} />
      {credits(rules.total_credits) && <p className="font-bold">Total: {credits(rules.total_credits)}</p>}
      {objs(rules.sections).map((s, i) => (
        <Block key={i} title={`${i + 1}. ${s.name}`}>
          <p className="text-[13px] text-ink-2">{[credits(s.credits), s.optional && "optional", s.alternative_of && `either/or choice “${s.alternative_of}”${s.track ? `, option “${s.track}”` : ""}`,
            s.double_count !== "unspecified" && `double counting ${s.double_count}`].filter(Boolean).join(" · ")}</p>
          <Notes o={{ when: s.when, exempt_if: s.exempt_if }} />
          <Node n={s.root as Obj} titles={titles} />
          {objs(s.advisories).length > 0 && <div className="mt-2 text-[13px]"><b>Advice only:</b><Lines items={objs(s.advisories).map((a) => String(a.text))} /></div>}
        </Block>
      ))}
      {objs(rules.constraints).length > 0 && (
        <Block title="Limits and policies">
          <ul className="space-y-2 text-sm">{objs(rules.constraints).map((c, i) => (
            <li key={i}><span className="mr-1 rounded bg-prog-3 px-1.5 text-xs font-bold">{String(c.kind).replace(/_/g, " ")}{c.value != null ? ` ${c.value}` : ""}</span>{String(c.text)}
              {list(c.codes).length > 0 && <div><Codes codes={list(c.codes)} titles={titles} /></div>}
              {objs(c.limits).map((l, j) => <Limit key={j} s={l} titles={titles} />)}<Notes o={{ when: c.when }} />
              <Extra o={c} known={["kind", "value", "text", "codes", "limits", "when"]} /></li>))}</ul>
        </Block>
      )}
      {objs(rules.advisories).length > 0 && <Block title="Advice only"><Lines items={objs(rules.advisories).map((a) => String(a.text))} /></Block>}
    </div>
  );
}

export function CourseRules({ rules, titles }: { rules: Obj; titles: Titles }) {
  return (
    <div className="space-y-3">
      <Doubts rules={rules} />
      <Block title="Before you take it">{rules.root ? <Node n={rules.root as Obj} titles={titles} /> : <p className="text-sm">Nothing required.</p>}</Block>
      {objs(rules.advisories).length > 0 && <Block title="Advice only"><Lines items={objs(rules.advisories).map((a) => String(a.text))} /></Block>}
    </div>
  );
}
