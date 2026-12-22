import type { Entry } from "@/lib/plan";

export interface EditionRef { id: number; label: string; status?: string }

/** First year of a catalog label: "2025-26" -> 2025. */
export const labelYear = (label: string) => parseInt(label.slice(0, 4), 10);

/** The academic year a student entering in this term belongs to (Spring 2025 belongs to 2024-25). */
export const academicYear = (e: Entry) => (e.season === "spring" || e.season === "winter" ? e.year - 1 : e.year);

export interface Choice { edition: EditionRef | null; auto: boolean; note: string | null }

/** Which catalog a student follows: their pick if they made one, else the catalog for the year they entered, else the nearest we have. */
export function chooseEdition(editions: EditionRef[], entry: Entry | null, override: string | null): Choice {
  if (editions.length === 0) return { edition: null, auto: true, note: null };
  const sorted = [...editions].sort((a, b) => a.label.localeCompare(b.label));
  const newest = sorted[sorted.length - 1];
  const picked = override ? sorted.find((e) => e.label === override) : undefined;
  if (picked) return { edition: picked, auto: false, note: null };
  if (!entry) return { edition: newest, auto: true, note: null };
  const want = academicYear(entry), wantLabel = `${want}-${String((want + 1) % 100).padStart(2, "0")}`;
  const exact = sorted.find((e) => labelYear(e.label) === want);
  if (exact) return { edition: exact, auto: true, note: null };
  const edition = want < labelYear(sorted[0].label) ? sorted[0] : newest;
  return { edition, auto: true, note: sorted.length > 1 || edition.label !== wantLabel ? `There is no ${wantLabel} catalog yet, so you are seeing ${edition.label}. Rules that changed in between may differ for you.` : null };
}
