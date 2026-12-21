"use client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import type { School } from "@/lib/types";

interface Ctx { school: School | null; schools: School[]; chooseSchool: (slug: string) => void; edition: number | null; loading: boolean; error: string | null }
const SchoolCtx = createContext<Ctx>({ school: null, schools: [], chooseSchool: () => {}, edition: null, loading: true, error: null });
export const useSchool = () => useContext(SchoolCtx);

function SchoolProvider({ children }: { children: ReactNode }) {
  const q = useQuery({ queryKey: ["schools"], queryFn: api.schools, staleTime: 5 * 60_000, retry: 1 });
  const me = useMe();
  const schools = (q.data ?? []).filter((s) => s.published_edition);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { try { setPicked(localStorage.getItem("pathfinder.school")); } catch { /* private mode: stay on the default */ } }, []);
  const chooseSchool = (slug: string) => { setPicked(slug); try { localStorage.setItem("pathfinder.school", slug); } catch { /* not saved */ } };
  // a signed-in student always sees their own school; otherwise the last one picked, else the first available
  const school = schools.find((s) => s.slug === me.data?.school.slug) ?? schools.find((s) => s.slug === picked) ?? schools[0] ?? null;
  useEffect(() => {
    // per-school theme: only the accent token changes; everything else is the shared design system
    document.documentElement.style.setProperty("--accent", school?.theme.accent ?? "#4b9cd3");
  }, [school]);
  const error = q.error ? "Could not reach the Pathfinder API." : q.data && !school ? "No catalog edition is available yet." : null;
  return <SchoolCtx.Provider value={{ school, schools, chooseSchool, edition: school?.published_edition?.id ?? null, loading: q.isLoading, error }}>{children}</SchoolCtx.Provider>;
}

export default function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } }));
  return <QueryClientProvider client={client}><SchoolProvider>{children}</SchoolProvider></QueryClientProvider>;
}
