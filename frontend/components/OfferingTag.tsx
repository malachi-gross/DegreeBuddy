import type { Offering } from "@/lib/types";

/** What the label says in a few words. History, never a promise: "Usually fall" means it has mostly run in fall. */
export const OFFERING_SHORT: Record<string, string> = {
  "every-term": "Runs most terms", fall: "Usually fall", spring: "Usually spring", sometimes: "Runs some terms",
  rare: "Rarely runs", new: "New course", "no-recent-record": "No recent sections",
};
const WARN = new Set(["rare", "new", "no-recent-record"]);

/** A small chip for a course card. Quiet for courses that run every term; the sentence of history is its tooltip. */
export function OfferingChip({ offering }: { offering?: Offering | null }) {
  if (!offering || offering.label === "every-term") return null;
  return (
    <span title={offering.text ?? undefined} className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${WARN.has(offering.label) ? "bg-warn-bg" : "bg-canvas"}`}>
      {OFFERING_SHORT[offering.label] ?? offering.label}
    </span>
  );
}

/** The full line for a course page, with the honest caveat. */
export function OfferingLine({ offering }: { offering?: Offering | null }) {
  if (!offering?.text) return null;
  return (
    <p className="mt-3 text-sm"><strong>{OFFERING_SHORT[offering.label] ?? offering.label}.</strong> {offering.text}.{" "}
      <span className="text-ink-2">This is history, not a promise: check the schedule of classes before you register.</span></p>
  );
}
