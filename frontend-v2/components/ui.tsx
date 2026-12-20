import type { Status } from "@/lib/types";

export const STATUS_STYLE: Record<Status, { bar: string; chip: string; label: string }> = {
  satisfied: { bar: "bg-ok", chip: "bg-gen text-ink", label: "Done" },
  partial: { bar: "bg-part", chip: "bg-prog-2 text-ink", label: "In progress" },
  unsatisfied: { bar: "bg-bad", chip: "bg-[#fbe0db] text-warn-ink", label: "Not yet" },
  unknown: { bar: "bg-unk", chip: "bg-prog-3 text-ink", label: "Needs a look" },
  not_applicable: { bar: "bg-free", chip: "bg-free text-ink-2", label: "N/A" },
};

export function StatusChip({ status }: { status: Status }) {
  const s = STATUS_STYLE[status];
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.chip}`}>{s.label}</span>;
}

export function Bar({ pct, status, label }: { pct: number; status: Status; label: string }) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} className="h-3 rounded-full bg-canvas">
      <div className={`h-3 rounded-full ${STATUS_STYLE[status].bar}`} style={{ width: `${p}%` }} />
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-[26px] bg-white p-5 ${className}`}>{children}</section>;
}
