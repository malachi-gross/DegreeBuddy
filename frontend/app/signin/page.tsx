"use client";
import { useTitle } from "@/lib/useTitle";
import Link from "next/link";
import { useState } from "react";
import { useSchool } from "@/app/providers";
import { api, ApiError } from "@/lib/api";
import { Card, Button } from "@/components/ui";

export default function SignIn() {
  const { school } = useSchool();
  useTitle("Sign in", school?.theme?.short_name ?? school?.name);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "sent" | "error"; msg?: string }>({ kind: "idle" });
  const domain = school?.email_domains?.[0];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "sending" });
    try { const r = await api.requestLink(email.trim()); setState({ kind: "sent", msg: `This link works for ${r.minutes} minutes and only once.` }); }
    catch (err) { setState({ kind: "error", msg: err instanceof ApiError ? err.message : "Could not reach the server. Try again." }); }
  }

  return (
    <main className="mx-auto max-w-md pt-4 sm:pt-10">
      <Card className="!p-6 sm:!p-8">
        <h1 className="text-3xl font-bold">Sign in</h1>
        <ul className="mt-3 space-y-1 text-sm text-ink-2"><li>✓ Keep your plan across devices</li><li>✓ Share it with an advisor by link</li><li>✓ Your current plan moves into your account</li></ul>
        {state.kind === "sent" ? (
          <div role="status" className="mt-3 space-y-2">
            <p className="font-semibold">Check your email.</p>
            <p className="text-ink-2">If <span className="font-medium text-ink">{email.trim()}</span> is a school address we support, a sign-in link is on its way. {state.msg}</p>
            <button onClick={() => setState({ kind: "idle" })} className="text-sm font-semibold underline">Use a different address</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-3 space-y-3">
            <p className="text-ink-2">Use your school email{domain ? ` (@${domain})` : ""}. We email you a one-time link, so there is no password.</p>
            <label className="block text-sm font-semibold">School email
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={domain ? `you@${domain}` : "you@school.edu"}
                className="mt-1 w-full rounded-md border-2 border-ink bg-surface px-4 py-3 text-base font-normal outline-none focus:shadow-pop" />
            </label>
            {state.kind === "error" && <p role="alert" className="text-sm text-warn-ink">{state.msg}</p>}
            <Button variant="primary" size="lg" disabled={state.kind === "sending"}>{state.kind === "sending" ? "Sending…" : "Email me a link"}</Button>
            <p className="text-xs text-ink-2">Signing in is optional. Without it your plan stays in this browser. <Link href="/plan" className="font-semibold underline">Back to my plan</Link></p>
          </form>
        )}
      </Card>
    </main>
  );
}
