"use client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { School } from "@/lib/types";

interface Ctx { school: School | null; edition: number | null; loading: boolean; error: string | null }
const SchoolCtx = createContext<Ctx>({ school: null, edition: null, loading: true, error: null });
export const useSchool = () => useContext(SchoolCtx);

function SchoolProvider({ children }: { children: ReactNode }) {
  const q = useQuery({ queryKey: ["schools"], queryFn: api.schools, staleTime: 5 * 60_000, retry: 1 });
  const school = q.data?.find((s) => s.published_edition) ?? null;
  useEffect(() => {
    // per-school theme: only the accent token changes; everything else is the shared design system
    document.documentElement.style.setProperty("--accent", school?.theme.accent ?? "#4b9cd3");
  }, [school]);
  const error = q.error ? "Could not reach the Pathfinder API." : q.data && !school ? "No catalog edition is available yet." : null;
  return <SchoolCtx.Provider value={{ school, edition: school?.published_edition?.id ?? null, loading: q.isLoading, error }}>{children}</SchoolCtx.Provider>;
}

export default function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } }));
  return <QueryClientProvider client={client}><SchoolProvider>{children}</SchoolProvider></QueryClientProvider>;
}
