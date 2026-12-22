"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { SchoolBands } from "@/components/SchoolBands";
import { useSchool } from "./providers";
import { useMe } from "@/lib/auth";

const hasContent = (raw: string | null) => { try { const p = raw && JSON.parse(raw); return !!p && (p.programs?.length > 0 || p.courses?.length > 0); } catch { return false; } };

export default function Home() {
  const router = useRouter();
  const me = useMe();
  const { schools, chooseSchool } = useSchool();
  const [plans, setPlans] = useState<Record<string, boolean>>({});
  const [chosen, setChosen] = useState<string | undefined>(undefined);   // a school this browser already picked
  const [ready, setReady] = useState(false);
  useEffect(() => { if (me.data) router.replace("/plan"); }, [me.data, router]);
  useEffect(() => {
    try {
      setChosen(localStorage.getItem("degreebuddy.school") ?? undefined);
      setPlans(Object.fromEntries(schools.map((s) => [s.slug, hasContent(localStorage.getItem(`degreebuddy.plan.v2.${s.slug}`))])));
    } catch { /* private mode */ }
    setReady(true);
  }, [schools]);
  // the strip under the header follows the school that is open
  const onOpen = useCallback((slug: string, byUser: boolean) => {
    const accent = schools.find((s) => s.slug === slug)?.theme.accent;
    if (accent) document.documentElement.style.setProperty("--landing-accent", accent);
    if (byUser) chooseSchool(slug);
  }, [schools, chooseSchool]);
  useEffect(() => () => { document.documentElement.style.removeProperty("--landing-accent"); }, []);
  const go = (slug: string, program: string | null) => {
    try { if (program && !plans[slug]) sessionStorage.setItem("degreebuddy.pick", JSON.stringify({ school: slug, program })); } catch { /* not remembered */ }
    chooseSchool(slug);
    router.push("/plan");
  };
  return (
    <main className="-mx-4 -mt-6 flex h-[calc(100dvh-134px)] min-h-[600px] flex-col sm:-mx-8 sm:h-[calc(100dvh-158px)] md:h-auto md:min-h-[calc(100dvh-94px)] lg:h-[calc(100dvh-94px)] lg:min-h-[620px]">
      <div className="bg-surface px-4 py-2.5 text-center sm:px-8 sm:py-3">
        <h1 className="text-xl font-bold leading-tight sm:text-3xl lg:text-4xl">What are you studying, and where?</h1>
        <p className="mt-0.5 hidden text-sm text-ink-2 sm:block">Pick your school, then your major, and see your plan before you sign up. Free, no account needed.</p>
      </div>
      {ready && schools.length > 0 && <SchoolBands schools={schools} initial={chosen ?? schools[0]?.slug} plans={plans} onOpen={onOpen} onGo={go} />}
      <p className="sr-only">Free for students. No account to start. Independent, not an official audit.</p>
    </main>
  );
}
