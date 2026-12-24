"use client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import "@/lib/migrate";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { chooseEdition, type EditionRef } from "@/lib/catalogYear";
import type { Entry } from "@/lib/plan";
import type { School } from "@/lib/types";

interface Ctx {
  school: School | null; schools: School[]; chooseSchool: (slug: string) => void; edition: number | null; loading: boolean; error: string | null;
  editions: EditionRef[]; editionInfo: EditionRef | null;                   // the catalog years we have, and the one this student follows
  catalogOverride: string | null; setCatalogOverride: (label: string | null) => void;
  catalogNote: string | null; setEntry: (e: Entry | null) => void;          // the plan page reports the entry term; the catalog follows it
}
const SchoolCtx = createContext<Ctx>({ school: null, schools: [], chooseSchool: () => {}, edition: null, loading: true, error: null, editions: [], editionInfo: null, catalogOverride: null, setCatalogOverride: () => {}, catalogNote: null, setEntry: () => {} });
export const useSchool = () => useContext(SchoolCtx);

function SchoolProvider({ children }: { children: ReactNode }) {
  const q = useQuery({ queryKey: ["schools"], queryFn: api.schools, staleTime: 5 * 60_000, retry: 1 });
  const me = useMe();
  const schools = (q.data ?? []).filter((s) => s.published_edition);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { try { setPicked(localStorage.getItem("degreebuddy.school")); } catch { /* private mode: stay on the default */ } }, []);
  const chooseSchool = (slug: string) => { setPicked(slug); try { localStorage.setItem("degreebuddy.school", slug); } catch { /* not saved */ } };
  // a signed-in student always sees their own school; otherwise the last one picked, else the first available
  const school = schools.find((s) => s.slug === me.data?.school.slug) ?? schools.find((s) => s.slug === picked) ?? schools[0] ?? null;
  useEffect(() => {
    // per-school theme: colors come from the school's config (data); everything else is the shared design system. A school with no theme gets the neutral one.
    const root = document.documentElement.style;
    const t = school?.theme ?? {};
    const accent = t.accent ?? "#4b9cd3";
    root.setProperty("--accent", accent);
    // text on the accent: the school's own choice, else dark on light accents and white on dark ones (WCAG relative luminance)
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    root.setProperty("--accent-ink", t.on_accent ?? (0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? "#0b2b40" : "#ffffff"));
    for (const [k, v] of [["--deep", t.deep], ["--tint", t.tint]] as const) { if (v) root.setProperty(k, v); else root.removeProperty(k); }
  }, [school]);
  const slug = school?.slug ?? null;
  const [entry, setEntry] = useState<Entry | null>(null);
  const [override, setOverride] = useState<string | null>(null);
  useEffect(() => {
    // before the plan page reports its entry term, use the one saved in this browser
    try {
      const raw = slug ? localStorage.getItem(`degreebuddy.plan.v2.${slug}`) : null;
      const e = raw ? (JSON.parse(raw) as { entry?: Entry }).entry : null;
      setEntry(e && typeof e.year === "number" && typeof e.season === "string" ? e : null);
      setOverride(slug ? localStorage.getItem(`degreebuddy.catalog.${slug}`) : null);
    } catch { /* private mode: follow the newest catalog */ }
  }, [slug]);
  const setCatalogOverride = (label: string | null) => { setOverride(label); try { if (slug) { if (label) localStorage.setItem(`degreebuddy.catalog.${slug}`, label); else localStorage.removeItem(`degreebuddy.catalog.${slug}`); } } catch { /* not saved */ } };
  const editions: EditionRef[] = school?.editions?.length ? school.editions : school?.published_edition ? [school.published_edition] : [];
  const choice = chooseEdition(editions, entry, override);
  const error = q.error ? "Could not reach the DegreeBuddy API." : q.data && !school ? "No catalog edition is available yet." : null;
  return <SchoolCtx.Provider value={{ school, schools, chooseSchool, edition: choice.edition?.id ?? null, loading: q.isLoading, error, editions, editionInfo: choice.edition, catalogOverride: override, setCatalogOverride, catalogNote: choice.note, setEntry }}>{children}</SchoolCtx.Provider>;
}

export default function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false,
    retry: (n, e) => n < 3 && !(e instanceof ApiError && (e.status < 500 || e.status === 503)) } } }));
  return <QueryClientProvider client={client}><SchoolProvider>{children}</SchoolProvider></QueryClientProvider>;
}
