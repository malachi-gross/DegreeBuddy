import { total, type Tally } from "@/lib/audit";

const SEG: { key: keyof Tally; label: string; cls: string }[] = [
  { key: "done", label: "Done", cls: "bg-ok" },
  { key: "inprog", label: "In progress", cls: "bg-[#8db3f5]" },
  { key: "planned", label: "Planned", cls: "bg-[repeating-linear-gradient(45deg,#78cba0,#78cba0_4px,#c5ead8_4px,#c5ead8_8px)]" },
  { key: "unknown", label: "Needs a look", cls: "bg-unk" },
  { key: "missing", label: "Still to do", cls: "bg-transparent" },
];
const pct = (t: Tally, k: keyof Tally) => (total(t) ? Math.round((100 * t[k]) / total(t)) : 0);

export function SegBar({ t, label, tall, size }: { t: Tally; label: string; tall?: boolean; size?: "sm" | "lg" }) {
  const sum = total(t) || 1;
  const done = pct(t, "done") + pct(t, "inprog"), planned = pct(t, "planned");
  return (
    <div role="img" aria-label={`${label}: ${done}% done or in progress, ${planned}% planned, ${pct(t, "unknown")}% needs a look, ${pct(t, "missing")}% still to do`}
      className={`flex w-full overflow-hidden rounded-sm border-2 border-ink bg-surface ${size === "sm" ? "h-2.5 border" : size === "lg" ? "h-6" : tall ? "h-4" : "h-3"}`}>
      {SEG.filter((s) => s.key !== "missing").map((s) => t[s.key] > 0 && <div key={s.key} className={s.cls} style={{ width: `${(100 * t[s.key]) / sum}%` }} />)}
    </div>
  );
}

export function Legend({ t }: { t: Tally }) {
  return (
    <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-2">
      {SEG.map((s) => pct(t, s.key) > 0 && (
        <li key={s.key} className="flex items-center gap-1">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${s.cls} ${s.key === "missing" ? "border border-ink/30" : ""}`} aria-hidden />{s.label} {pct(t, s.key)}%
        </li>
      ))}
    </ul>
  );
}
