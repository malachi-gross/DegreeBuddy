import { GraduationCap } from "lucide-react";

/** DegreeBuddy's own mark and wordmark. `tint` (a school color) colors the mark's dot so the brand takes on each school's flavor. */
export function BrandMark({ size = 32, tint, light = false }: { size?: number; tint?: string; light?: boolean }) {
  return (
    <span aria-hidden className={`relative grid shrink-0 place-items-center rounded-[28%] ${light ? "bg-white text-[#14213d]" : "bg-[#14213d] text-white"}`} style={{ width: size, height: size }}>
      <GraduationCap size={size * 0.62} strokeWidth={2.2} />
      <span className={`absolute -right-[10%] -top-[10%] rounded-full border-2 ${light ? "border-[#14213d]" : "border-white"}`} style={{ width: size * 0.32, height: size * 0.32, background: tint ?? "var(--color-accent)" }} />
    </span>
  );
}

export function Wordmark({ size = 32, tint, className = "", light = false }: { size?: number; tint?: string; className?: string; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandMark size={size} tint={tint} light={light} />
      <b className={`font-display font-bold leading-none tracking-tight ${light ? "text-white" : "text-[#14213d]"}`} style={{ fontSize: size * 0.72 }}>
        Degree<span style={{ color: light ? "#fff" : tint ?? "var(--color-deep)", opacity: light ? 0.8 : 1 }}>Buddy</span>
      </b>
    </span>
  );
}
