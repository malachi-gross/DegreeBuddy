import type { Slot } from "./types";

/** Approximate term windows (month, day) by term name. Catalogs do not publish exact dates, so these are labelled as approximate. */
const WINDOW: Record<string, [[number, number], [number, number]]> = {
  fall: [[8, 20], [12, 10]],
  spring: [[1, 10], [5, 5]],
  summer: [[5, 15], [8, 10]],
  winter: [[12, 15], [1, 5]],
};
const pad = (n: number) => String(n).padStart(2, "0");
const day = (y: number, m: number, d: number) => `${y}${pad(m)}${pad(d)}`;
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
/** RFC 5545 lines are limited to 75 octets; fold longer ones. */
const fold = (l: string): string => (l.length <= 74 ? l : l.slice(0, 74) + "\r\n" + fold(" " + l.slice(74)));

export interface IcsCourse { code: string; title: string; credits: number; term: number; status: string }

/** One all-day event per term (end date exclusive, as iCalendar requires) listing that term's courses. */
export function planToIcs(slots: Slot[], courses: IcsCourse[], product = "DegreeBuddy"): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${product}//Degree plan//EN`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const s of slots) {
    const cs = courses.filter((c) => c.term === s.ordinal);
    if (!cs.length) continue;
    const w = WINDOW[s.name] ?? WINDOW.fall;
    const startY = s.name === "winter" ? s.year - 1 : s.year;
    const endY = s.name === "winter" ? s.year : s.year;
    const total = cs.reduce((x, c) => x + c.credits, 0);
    const end = new Date(Date.UTC(endY, w[1][0] - 1, w[1][1] + 1));
    const desc = `${cs.map((c) => `${c.code} ${c.title} (${c.credits} cr${c.status === "completed" ? ", completed" : ""})`).join("\n")}\n\nTerm dates are approximate. Check your school's academic calendar.`;
    lines.push("BEGIN:VEVENT", `UID:${s.key}-${cs.length}@degreebuddy.com`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day(startY, w[0][0], w[0][1])}`, `DTEND;VALUE=DATE:${day(end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate())}`,
      `SUMMARY:${esc(`${s.label}: ${cs.map((c) => c.code).join(", ")} (${total} cr)`)}`, `DESCRIPTION:${esc(desc)}`, "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function downloadIcs(name: string, ics: string) {
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${name.replace(/[^\w-]+/g, "-").toLowerCase() || "degree-plan"}.ics`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
