import type { ReviewDetail, ReviewEdition, ReviewKind, ReviewRow, ReviewSource, NoCredit, ImportResult, Calendar, Me, PlanData, PlanMeta, PlanFull, PlanVersionMeta, GeneratedPlan, PlanOptions, SwapResult, Flex, RegSession, PoolFilter, Audit, CourseDetail, CourseSummary, Issue, NodeResult, ProgramDetail, ProgramSummary, School, SharedPlanOut, ShareMeta, StudentIn } from "./types";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  // cookies carry the session; state-changing calls also send the CSRF header the API requires
  const unsafe = init?.method && init.method !== "GET";
  const res = await fetch(`${BASE}${path}`, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...(unsafe ? { "X-DegreeBuddy-CSRF": "1" } : {}), ...init?.headers } });
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail); } catch { /* keep statusText */ }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}
/** Upload files for course import (multipart: no JSON content type, the browser sets the boundary). Files are not stored by the server. */
async function upload<T>(path: string, files: File[]): Promise<T> {
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f, f.name));
  const res = await fetch(`${BASE}${path}`, { method: "POST", body: fd, credentials: "include", headers: { "X-DegreeBuddy-CSRF": "1" } });
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail); } catch { /* keep statusText */ }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}
const send = <T,>(method: string, path: string, body?: unknown) => call<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const post = <T,>(path: string, body: unknown) => call<T>(path, { method: "POST", body: JSON.stringify(body) });

export const api = {
  schools: () => call<School[]>("/schools"),
  courses: (ed: number, q: string, limit = 25, offset = 0, subjects: string[] = [], level = 0, attrs: string[] = [], levelMin = 0) => {
    const u = new URLSearchParams({ q, limit: String(limit), offset: String(offset) });
    subjects.forEach((x) => u.append("subject", x)); attrs.forEach((x) => u.append("attr", x)); if (level) u.set("level", String(level)); if (levelMin) u.set("level_min", String(levelMin));
    return call<{ total: number; items: CourseSummary[] }>(`/editions/${ed}/courses?${u}`);
  },
  attributes: (ed: number) => call<{ value: string; count: number }[]>(`/editions/${ed}/attributes`),
  subjects: (ed: number) => call<{ subject: string; count: number }[]>(`/editions/${ed}/subjects`),
  importFiles: (ed: number, files: File[]) => upload<ImportResult>(`/editions/${ed}/import`, files),
  course: (ed: number, code: string) => call<CourseDetail>(`/editions/${ed}/courses/${encodeURIComponent(code)}`),
  programs: (ed: number) => call<ProgramSummary[]>(`/editions/${ed}/programs`),
  program: (ed: number, slug: string) => call<ProgramDetail>(`/editions/${ed}/programs/${encodeURIComponent(slug)}`),
  audit: (ed: number, student: StudentIn, programs: string[]) =>
    post<{ audits: Audit[]; no_credit?: NoCredit[] }>(`/editions/${ed}/audit`, { student, programs }),
  validate: (ed: number, student: StudentIn) =>
    post<{ ok: boolean; issues: Issue[] }>(`/editions/${ed}/plan/validate`, { student }),
  links: (ed: number, codes: string[]) => post<{ needs: Record<string, string[]> }>(`/editions/${ed}/plan/links`, { codes }),
  pool: (ed: number, include: PoolFilter[], exclude: PoolFilter[], q: string, hide: string[]) =>
    post<{ items: { code: string; title: string; credits: [number, number] }[]; truncated: boolean; unmatchable: string[] }>(`/editions/${ed}/pool/courses`, { include, exclude, q: q || null, hide_codes: hide, limit: 40 }),
  calendar: (ed: number, cohort: string) => call<Calendar>(`/editions/${ed}/calendar?${new URLSearchParams({ cohort, count: "41" })}`),
  generate: (ed: number, student: StudentIn, programs: string[], options: PlanOptions) =>
    post<GeneratedPlan>(`/editions/${ed}/plan/generate`, { student, programs, options: { ...options, time_limit_s: 20 } }),
  swaps: (ed: number, student: StudentIn, programs: string[], code: string) =>
    post<SwapResult>(`/editions/${ed}/plan/swaps`, { student, programs, code }),
  flexibility: (ed: number, student: StudentIn, programs: string[], term: number) =>
    post<{ term: number; courses: Flex[] }>(`/editions/${ed}/plan/flexibility`, { student, programs, term }),
  startRegistration: (ed: number, student: StudentIn, programs: string[], term: number) =>
    post<RegSession>(`/editions/${ed}/registration`, { student, programs, term }),
  registration: (token: string) => call<RegSession>(`/registration/${encodeURIComponent(token)}`),
  registrationTap: (token: string, code: string, action: "got_it" | "full" | "undo" | "skip", version: number) =>
    post<RegSession>(`/registration/${encodeURIComponent(token)}/tap`, { code, action, version }),
  registrationSwap: (token: string, code: string, to: string, version: number) =>
    post<RegSession>(`/registration/${encodeURIComponent(token)}/swap`, { code, to, version }),
  checkRequisites: (ed: number, student: StudentIn, code: string, term: number) =>
    post<NodeResult>(`/editions/${ed}/requisites/check`, { student, code, term }),

  // accounts and saved plans
  session: () => call<{ user: Me | null }>("/auth/session").then((r) => r.user),
  requestLink: (email: string) => post<{ sent: boolean; minutes: number }>("/auth/request-link", { email }),
  verify: (token: string) => post<{ id: number; email: string }>("/auth/verify", { token }),
  logout: () => post<unknown>("/auth/logout", {}),
  logoutAll: () => post<unknown>("/auth/logout-all", {}),
  deleteAccount: () => send<unknown>("DELETE", "/me"),
  plans: () => call<PlanMeta[]>("/plans"),
  plan: (id: string) => call<PlanFull>(`/plans/${id}`),
  createPlan: (name: string, data: PlanData, edition_id: number | null) => post<PlanFull>("/plans", { name, data, edition_id }),
  savePlan: (id: string, base_version: number, patch: { name?: string; data?: PlanData }) => send<PlanFull>("PUT", `/plans/${id}`, { base_version, ...patch }),
  deletePlan: (id: string) => send<unknown>("DELETE", `/plans/${id}`),
  planVersions: (id: string) => call<PlanVersionMeta[]>(`/plans/${id}/versions`),
  createShare: (plan_id: string, days = 90) => post<ShareMeta & { token: string }>("/shares", { plan_id, days }),
  advisorStatus: () => call<{ enabled: boolean }>("/advisor/status"),
  shares: () => call<ShareMeta[]>("/shares"),
  revokeShare: (id: number) => send<unknown>("DELETE", `/shares/${id}`),
  sharedPlan: (token: string) => call<SharedPlanOut>(`/shared/${encodeURIComponent(token)}`),
  restorePlan: (id: string, base_version: number, version: number) => post<PlanFull>(`/plans/${id}/restore`, { base_version, version }),

  // catalog review (reviewer accounts only)
  reviewEditions: () => call<ReviewEdition[]>("/admin/review/editions"),
  reviewItems: (ed: number, type: ReviewKind) => call<ReviewRow[]>(`/admin/review/${ed}/items?type=${type}`),
  reviewItem: (ed: number, type: ReviewKind, key: string) => call<ReviewDetail>(`/admin/review/${ed}/item?${new URLSearchParams({ type, key })}`),
  reviewSource: (ed: number, type: ReviewKind, key: string) => call<ReviewSource>(`/admin/review/${ed}/source?${new URLSearchParams({ type, key })}`),
  reviewVerdict: (ed: number, body: { type: ReviewKind; key: string; action: "approve" | "flag" | "undo"; note: string; seen: string }) => post<ReviewDetail>(`/admin/review/${ed}/verdict`, body),
};
