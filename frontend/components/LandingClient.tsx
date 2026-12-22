"use client";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { useMe } from "@/lib/auth";
import { LANDING } from "@/lib/landing";

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The landing page's only page-level behaviour: open the saved school when arriving from inside the app (the inline script only runs on a full load), and send a signed-in student to their plan. */
export default function LandingClient() {
  const router = useRouter();
  const me = useMe();
  useEffect(() => { if (me.data) router.replace("/plan"); }, [me.data, router]);
  useBeforePaint(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("degreebuddy.school"); } catch { /* private mode */ }
    document.documentElement.dataset.school = LANDING.some((s) => s.slug === saved) ? saved! : LANDING[0].slug;
    return () => { delete document.documentElement.dataset.school; };
  }, []);
  return null;
}
