import type { ReactNode } from "react";

/** The planner's raw reason, in plain words, with what the student can do about it. */
export function explainSkipped(reason: string): { why: string; todo: string } {
  const r = reason.toLowerCase();
  if (r.includes("not in this catalog")) return { why: "it is not in the catalog year you are following", todo: "Pick a replacement from the catalog, or ask your advisor whether it was renamed." };
  if (r.includes("permission or placement")) return { why: "it needs permission or a placement result", todo: "Get the approval, then add the course yourself." };
  if (r.includes("cannot be met together")) return { why: "it conflicts with other requirements in this plan", todo: "Ask your advisor which to prioritise, or allow more terms and plan again." };
  if (r.includes("too few of its courses") || r.includes("none of its courses")) return { why: "too few of its courses are in this catalog to fill it automatically", todo: "Choose courses for it from the list in your degree audit." };
  return { why: reason, todo: "Check it with your advisor." };
}

export function SkippedList({ items, intro }: { items: { code: string; reason: string }[]; intro: ReactNode }) {
  return (
    <div>
      <p>{intro}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-5">
        {items.map((s) => {
          const e = explainSkipped(s.reason);
          return <li key={s.code}><strong>{s.code}</strong>: left out because {e.why}. <span className="text-ink-2">{e.todo}</span></li>;
        })}
      </ul>
    </div>
  );
}
