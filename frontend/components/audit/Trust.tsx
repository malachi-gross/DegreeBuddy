import { ExternalLink, ShieldQuestion } from "lucide-react";
import type { Trust } from "@/lib/types";

/** Shown wherever a program's progress is: who has checked the rules behind it. Nothing for rules a person has approved. */
export function TrustNote({ trust, url, className = "" }: { trust?: Trust | null; url?: string; className?: string }) {
  if (trust === "reviewed") return null;
  const link = url && <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 whitespace-nowrap font-semibold underline underline-offset-2">Official catalog page<ExternalLink size={12} aria-hidden /></a>;
  if (trust === "low") return (
    <p role="note" className={`rounded-lg border-2 border-part bg-warn-bg px-3.5 py-2.5 text-sm ${className}`}>
      <strong>We can’t tell you how complete this program is.</strong> Its requirements were hard to read and may be missing or wrong here. Use the list as a starting point only, and follow your advisor. {link}
    </p>
  );
  return (
    <p className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-2 ${className}`}>
      <span className="inline-flex items-center gap-1 rounded bg-warn-bg px-2 py-0.5 font-bold text-warn-ink"><ShieldQuestion size={13} aria-hidden />Not yet checked by a person</span>
      <span>Software read these rules. Confirm them before you rely on this.</span> {link}
    </p>
  );
}
