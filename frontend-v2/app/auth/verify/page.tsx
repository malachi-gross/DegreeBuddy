"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { Card } from "@/components/ui";

// Verification is a POST made by this page, so mail scanners that merely open the link cannot use up the token.
// The promise is kept at module level so React strict-mode's double effect cannot spend the token twice.
let inflight: { token: string; p: Promise<unknown> } | null = null;

function Verify() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) { setError("This link is missing its token."); return; }
    window.history.replaceState(null, "", "/auth/verify");     // keep the token out of history and referrers
    if (!inflight || inflight.token !== token) inflight = { token, p: api.verify(token) };
    inflight.p.then(async () => { await qc.invalidateQueries({ queryKey: ["me"] }); router.replace("/plan"); })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Could not sign you in."));
  }, [token, router, qc]);

  return error ? (
    <Card><h1 className="text-2xl font-bold">Sign-in link didn’t work</h1><p role="alert" className="mt-2 text-ink-2">{error} Links expire after 15 minutes and work once.</p>
      <Link href="/signin" className="mt-4 inline-block rounded-full bg-ink px-5 py-2.5 font-semibold text-white">Get a new link</Link></Card>
  ) : <Card><p role="status" className="font-semibold">Signing you in…</p></Card>;
}

export default function Page() {
  return <main className="mx-auto max-w-md pt-8"><Suspense fallback={null}><Verify /></Suspense></main>;
}
