import type { components } from "./api-schema";

export type StudentIn = components["schemas"]["StudentIn"];
/** The student's own override of one course's requisite warnings (their claim; DegreeBuddy does not verify it). */
export interface CourseOverride { confirmed: string[]; substitutes: { need: string; taken: string | null }[]; dismissed: boolean; note: string | null }
export type EnrollmentIn = components["schemas"]["EnrollmentIn"] & { override?: CourseOverride | null; grade_floor?: string | null };
export type PoolFilter = components["schemas"]["Filter"];
export interface PoolRequest { include: PoolFilter[]; exclude: PoolFilter[]; title: string }

export type Status = "satisfied" | "partial" | "unsatisfied" | "unknown" | "not_applicable";

export interface NodeResult {
  type: string;
  status: Status;
  label: string | null;
  text: string;
  codes: string[];
  basis: "completed" | "in_progress" | "planned" | null;
  earned: number;
  weight: number;
  needs: Record<string, unknown>;
  notes: string[];
  children?: NodeResult[];
}

export interface SectionResult extends NodeResult {
  name: string;
  optional: boolean;
  track: string | null;
  alternative_of: string | null;
  credits_stated: [number, number | null] | null;
}

/** reviewed: a person approved the rules. unreviewed: read by software only. low: read badly, so no completion claim is made. */
export type Trust = "reviewed" | "unreviewed" | "low";

export interface Audit {
  slug: string;
  trust?: Trust;
  status: Status;
  percent: number | null;        // null when trust is "low"
  sections: SectionResult[];
  optional_sections: SectionResult[];
  alternatives: Record<string, { chosen: string; tracks: Record<string, { status: Status; percent: number | null }> }>;
  constraints: { kind: string; text: string; status: string; note?: string; actual?: number }[];
  credits_counted: number;
  credits_required: number | null;
  gpa: number | null;
  notes: string[];
  no_credit?: NoCredit[];
  to_confirm?: string[];         // sections a person must confirm
  credits_short?: number;        // credits below the total the catalog states for the program
}

/** A course over a limit that no tracked program counts: it earns no credit toward the degree. */
export interface NoCredit { code: string; credits: number; why: string }

export interface Issue {
  severity: "error" | "warning" | "info";
  kind: string;
  term: number | null;
  code: string | null;
  message: string;
  detail: Record<string, unknown>;
}

export interface Slot { ordinal: number; key: string; label: string; name: string; year: number; kind: string; optional: boolean; credit_min: number; credit_max: number; open?: boolean }      // open: a student can still join this term
export interface Calendar { slots: Slot[]; terms: { name: string; optional: boolean }[]; degree_credits: number | null; light_cap?: number; max_credit_choices?: number[]; unit_label?: string; default_course_credits?: number }
export interface PlanItem { code: string | null; title: string; credits: number; term: number; kind: "course" | "free_elective"; flags: string[] }
export interface GeneratedPlan {
  status: "ok" | "verified_with_gaps" | "failed_verification" | "infeasible" | "error";
  message: string; first_term?: number; complete?: boolean; blank_credits?: number; conflicts?: { code: string; term: number; text: string }[]; items: PlanItem[]; terms_used: number; audits: Audit[]; issues: Issue[]; assumptions: string[]; skipped?: { code: string; reason: string }[]; no_credit?: NoCredit[]; offering_notes?: { code: string; term: number; label: string; text: string }[]; stats: Record<string, unknown>;
}
export interface PlanOptions { regular_terms: number; summers: "no" | "avoid" | "use"; load: "light" | "balanced" | "fast"; lock_planned: boolean; move?: string[]; max_credits?: number | null; light_seasons?: ("fall" | "spring" | "winter")[]; use_offerings?: boolean }
export interface School {
  slug: string;
  name: string;
  attribute_labels?: Record<string, string>;
  filter_attributes?: string[];
  graduate_from?: number;
  theme: { accent?: string; deep?: string; on_accent?: string; tint?: string; short_name?: string; nickname?: string; monogram?: string; logo?: string; logo_kind?: "mark" | "wordmark" };
  email_domains?: string[];
  calendar?: { terms: { name: string; optional: boolean }[]; degree_credits: number | null; light_cap?: number; max_credit_choices?: number[]; unit_label?: string; default_course_credits?: number };
  portal?: { portal?: string; cart?: string; registration_url?: string };
  registration?: { windows?: { term: string; opens: string; note?: string }[] };
  supports?: Record<string, boolean>;
  sample_plan?: [code: string, title: string, kind: number][][];     // the landing-page hero plan, from the school pack
  published_edition: { id: number; label: string; status?: string } | null;
  editions?: { id: number; label: string; status?: string }[];     // every catalog year we have, oldest first
}

/** How often a course has run, from the school's schedule history. `text` is worded as history ("Ran in 5 of the last 5 falls"). */
export interface Offering { label: "every-term" | "fall" | "spring" | "sometimes" | "rare" | "new" | "no-recent-record"; text: string | null }
export interface CourseSummary { code: string; title: string; credits: [number, number]; attributes: Record<string, string[]>; offering?: Offering | null }
export interface CourseDetail extends CourseSummary {
  description: string; grading: string | null; repeat_rules: string | null; requisites_text: string; source_url: string;
  requisites: { rules: { root: ReqNode | null; unparsed: string | null }; confidence: string; status: string } | null;
  aliases: { code: string; kind: string }[];
}
export interface ReqNode { type: string; code?: string; text?: string; kind?: string; n?: number; min_grade?: string | null; children?: ReqNode[]; label?: string | null }
export interface ProgramSummary { slug: string; name: string; kind: string | null; has_rules: boolean; trust?: Trust | null; url?: string }
export interface ProgramDetail { slug: string; name: string; kind: string | null; url: string; sample_plan: { term: string; items: string[][] }[] | null; rules?: { trust?: Trust; rules?: { sections?: { name: string; optional?: boolean }[] } } | null }

// ---- accounts and saved plans (mirror the API's strict payload models)
// ---- catalog review (reviewer accounts only)
export type ReviewKind = "program" | "course";
export type ReviewState = "open" | "approved" | "flagged";
export interface ReviewEdition { id: number; label: string; status: string; school: string; short_name: string | null }
export interface ReviewRow { key: string; name: string; group: string | null; state: ReviewState; confidence: string | null; has_rule: boolean; reviewed_by: string | null }
export interface ReviewDetail {
  type: ReviewKind; key: string; name: string; url: string; state: ReviewState; note: string; seen: string; titles: Record<string, string>; reasons: string[];
  rule: { rules: Record<string, unknown>; corrected: boolean; confidence: string; status: string; reviewed_by: string | null; updated_at: string } | null;
  course?: { credits: [number, number]; description: string; requisites_text: string; grading: string | null; repeat_rules: string | null; attributes: Record<string, string[]>; aliases: { code: string; kind: string }[] };
}
export interface ReviewSource { url: string; embed: string | null; html: string | null; found: boolean }

export interface Me { id: number; email: string; admin?: boolean; school: { slug: string; name: string } }
export interface PlanData {
  v?: number;                    // saved-plan format version; the server upgrades older plans when it reads them
  entry: { year: number; season: string };
  programs: string[];
  courses: { code: string; title: string; credits: number; term: number; status: "completed" | "in_progress" | "planned"; source: "resident" | "by_exam" | "transfer" | "ap"; placeholder?: boolean; override?: CourseOverride; grade_floor?: string }[];
  showSummers: boolean;
}
export interface PlanMeta { id: string; name: string; version: number; edition_id: number | null; catalog_label: string; created_at: string; updated_at: string }
export interface PlanFull extends PlanMeta { data: PlanData }
export interface PlanVersionMeta { version: number; name: string; saved_at: string; courses: number }

export interface ShareMeta { id: number; name: string; created_at: string; expires_at: string | null }
export interface SharedPlanOut { name: string; data: PlanData; edition_id: number | null; school: string | null; school_name: string | null; shared_at: string }

/** Course import: what the server found in dropped files, matched against the catalog. */
export interface ImportRow {
  id: number; code: string; as_written: string; match: { code: string; title: string; credits: number } | null; title: string | null;
  term: { season: string; year: number; label: string } | null; grade: string | null; credits: number | null;
  status: "completed" | "in_progress" | "planned" | "failed" | "withdrawn" | null; credit_source: "transfer" | "ap" | "by_exam" | null;
  include: boolean; flags: string[]; source: string; line: string;
}
export interface ImportFileNote { name: string; ok: boolean; message: string | null; code?: string; rows: number }
export interface ImportResult { files: ImportFileNote[]; rows: ImportRow[] }

export interface SwapOption { code: string; title: string; credits: number; term: number; certainty: "sure" | "check"; credit_delta: number; reasons: string[]; offering: Offering | null }
export interface WaitMove { code: string; from_term: number; to_term: number; from_label: string; to_label: string }
/** Taking the same course later: which other courses move, and whether graduation slips. */
export interface WaitOption { code: string; from_term: number; to_term: number; to_label: string; label: "flexible" | "watch" | "critical"; moves: WaitMove[]; graduation: { delayed: boolean; terms: number; from_label: string; to_label: string; assumed: boolean }; reasons: string[]; offering: Offering | null }
export interface SwapResult { dropped: string; term: number; swaps: SwapOption[]; blocked: { code: string; reasons: string[] }[]; needed: boolean; message: string; wait?: WaitOption | null }
export interface Flex { code: string; label: "flexible" | "watch" | "critical"; needed: boolean; sure: number; options: number; swaps: SwapOption[]; wait?: WaitOption | null }

export interface RegItem { code: string; title: string; credits: number; status: "todo" | "registered" | "full" | "swapped" | "dropped"; label: "critical" | "watch" | "flexible" | "unknown"; reason: string; needed?: boolean; dependents: string[]; options: number; swaps: SwapOption[]; swap_message?: string; wait?: WaitOption | null; swapped_to: string | null; replaces?: string }
export interface RegSummary { done: boolean; registered: string[]; swapped: { from: string; to: string }[]; unresolved: string[]; remaining: string[] }
export interface RegSession { version: number; term: number; term_key: string | null; programs: string[]; items: RegItem[]; summary: RegSummary; edition_id: number | null; expires_at: string; token?: string }
