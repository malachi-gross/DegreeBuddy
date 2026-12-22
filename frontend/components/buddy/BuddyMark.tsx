"use client";
import { BrandMark } from "@/components/Brand";

const NAVY = "#14213d";

/** Buddy's avatar: the DegreeBuddy mark. `thinking` makes the route inside the D draw itself over and over. */
export function BuddyAvatar({ size = 32, tint, thinking = false }: { size?: number; tint?: string; thinking?: boolean }) {
  if (!thinking) return <BrandMark size={size} tint={tint} />;
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-[26%]" style={{ width: size, height: size, background: NAVY }}>
      <svg viewBox="13 8 42 48" style={{ height: size * 0.66 }}>
        <path d="M14 9H31a23 23 0 0 1 0 46H14Z" fill="#fff" />
        <path className="buddy-route" pathLength={100} d="M27 46C27 38 41 41 41 33C41 26 29 28 30 21" fill="none" stroke={NAVY} strokeWidth="3.6" strokeLinecap="round" />
        <circle cx="27" cy="46" r="3.8" fill={NAVY} />
        <circle className="buddy-dot" cx="30" cy="21" r="5.2" fill={tint ?? "var(--color-accent)"} />
      </svg>
    </span>
  );
}

/** The "working" row under the last message: the animated mark and what Buddy is doing right now. */
export function BuddyThinking({ status, tint }: { status: string; tint?: string }) {
  return (
    <div role="status" aria-live="polite" className="buddy-rise flex items-center gap-2.5 py-1">
      <BuddyAvatar size={28} tint={tint} thinking />
      <span key={status} className="buddy-rise buddy-shimmer text-[13px] font-semibold text-ink-2">{status || "Thinking"}…</span>
    </div>
  );
}
