import data from "./landing.json";
import type { School } from "./types";

/** One school on the landing page. Written by `python -m degreebuddy.tools.landing_snapshot`, which checks every plan against the catalog first; never edit landing.json by hand. */
export interface LandingSchool {
  slug: string; name: string; theme: School["theme"]; majors: number;
  unit: string; total: number; program: string; gen_ed: boolean; assumes: string;
  terms: [code: string, title: string, kind: number, credits: number][][];     // eight terms; kind: 0 major, 1 math and science, 2 general education, 3 elective; code "" = free elective
  covers: [requirement: string, codes: string[]][];
  routes: [earlier: string, later: string][];                                  // planned prerequisites, for the map
  lanes: Record<string, number>;                                               // where each course sits on the map, across its term
  backup: { full: string; instead: [code: string, title: string][] };
}
// "Calculus II" never wraps before its numeral
const keepNumeral = (t: string) => t.replace(/ (I{1,3}|[12])$/, "\u00a0$1");
export const LANDING = (data as unknown as LandingSchool[]).map((s) => ({ ...s, terms: s.terms.map((term) => term.map(([c, t, k, n]) => [c, keepNumeral(t), k, n])) }) as LandingSchool);
export const KIND_NAME = ["Major", "Math and science", "General education", "Elective"];
export const kindColor = (k: number) => ["var(--color-accent)", "#d9822b", "#7a5fd0", "#9aa3b2"][k];
export const shortName = (s: LandingSchool) => s.theme.short_name ?? s.name;
export const termTotal = (t: LandingSchool["terms"][number]) => t.reduce((n, c) => n + c[3], 0);
export const shortUnit = (s: { unit: string }) => (s.unit === "credits" ? "cr" : s.unit);
