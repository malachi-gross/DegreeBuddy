import Link from "next/link";
import type { Status } from "@/lib/types";

export const STATUS_STYLE: Record<Status, { bar: string; chip: string; label: string }> = {
  satisfied: { bar: "bg-ok", chip: "bg-gen text-ink", label: "Done" },
  partial: { bar: "bg-part", chip: "bg-prog-2 text-ink", label: "In progress" },
  unsatisfied: { bar: "bg-bad", chip: "bg-bad-bg text-warn-ink", label: "Not yet" },
  unknown: { bar: "bg-unk", chip: "bg-prog-3 text-ink", label: "Needs a look" },
  not_applicable: { bar: "bg-free", chip: "bg-free text-ink-2", label: "N/A" },
};

/** `basis` is how the requirement is met: a requirement met only by planned courses reads "Planned", never "Done". */
export function StatusChip({ status, basis }: { status: Status; basis?: "completed" | "in_progress" | "planned" | null }) {
  const s = STATUS_STYLE[status];
  const label = status === "satisfied" && basis === "planned" ? "Planned" : status === "satisfied" && basis === "in_progress" ? "In progress" : s.label;
  return <span className={`inline-block shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${s.chip}`}>{label}</span>;
}

export function Bar({ pct, status, label }: { pct: number; status: Status; label: string }) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} className="h-4 overflow-hidden rounded-sm border-2 border-ink bg-surface">
      <div className={`h-full ${STATUS_STYLE[status].bar}`} style={{ width: `${p}%` }} />
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl bg-surface p-5 shadow-card ${className}`}>{children}</section>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-2xl bg-ink/[0.07] ${className}`} />;
}

export function PlanSkeleton() {
  return (
    <div role="status" aria-label="Loading your plan" className="mx-auto max-w-[1500px] space-y-5">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-5 w-96 max-w-full" />
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
      </div>
    </div>
  );
}

const BTN = {
  primary: "border-2 border-ink bg-ink text-on-ink hover:bg-ink/90",
  accent: "border-2 border-ink bg-accent text-accent-ink hover:brightness-95",
  secondary: "border-2 border-ink bg-surface text-ink hover:bg-tint",
  ghost: "border-2 border-transparent text-ink-3 hover:border-ink/25 hover:bg-ink/5",
  soft: "border-2 border-transparent bg-tint text-ink hover:border-ink",
  danger: "border-2 border-warn-ink bg-surface text-warn-ink hover:bg-warn-ink/5",
} as const;
const SIZE = { sm: "px-3 py-1 text-sm", md: "px-4 py-1.5 text-sm", lg: "px-5 py-2.5" } as const;

/** Single source for buttons. Pass href to render a link. */
export function Button({ variant = "secondary", size = "md", className = "", href, ...rest }: {
  variant?: keyof typeof BTN; size?: keyof typeof SIZE; href?: string; className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const cls = `inline-flex items-center justify-center gap-1.5 rounded-md font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${BTN[variant]} ${SIZE[size]} ${className}`;
  if (href) return <Link href={href} className={cls}>{rest.children}</Link>;
  return <button {...rest} className={cls} />;
}

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>{sub && <p className="mt-1.5 text-ink-2">{sub}</p>}</div>
      {children}
    </div>
  );
}
