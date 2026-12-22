"use client";
import { useTitle } from "@/lib/useTitle";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { Card, Button } from "@/components/ui";

export default function Account() {
  useTitle("Account");
  const me = useMe();
  const qc = useQueryClient();
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const gone = () => { qc.setQueryData(["me"], null); qc.removeQueries({ queryKey: ["plans"] }); router.push("/plan"); };

  if (me.isLoading) return null;
  if (!me.data) return <main className="mx-auto max-w-lg pt-8"><Card><p>You are not signed in.</p><Link href="/signin" className="mt-3 inline-block rounded-md bg-ink px-5 py-2.5 font-semibold text-on-ink">Sign in</Link></Card></main>;

  return (
    <main className="mx-auto max-w-lg space-y-4 pt-8">
      <Card>
        <h1 className="text-2xl font-bold">Account</h1>
        <p className="mt-1 text-ink-2">{me.data.email} · {me.data.school.name}</p>
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Sessions</h2>
        <p className="mt-1 text-sm text-ink-2">Sign-in lasts 30 days on each browser. Signing out everywhere ends every session, including this one.</p>
        <Button variant="ghost" size="lg" onClick={async () => { await api.logoutAll(); gone(); }} className="mt-3">Sign out everywhere</Button>
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Delete account</h2>
        <p className="mt-1 text-sm text-ink-2">Permanently deletes your account, every saved plan and their history. This cannot be undone. Type <b>delete</b> to confirm.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input aria-label="Type delete to confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="rounded-2xl bg-canvas px-4 py-2" />
          <button disabled={confirm.trim().toLowerCase() !== "delete"} onClick={async () => { try { await api.deleteAccount(); gone(); } catch { setNote("Could not delete the account. Try again."); } }}
            className="rounded-md bg-[#e58b7a] px-5 py-2 text-sm font-semibold text-ink disabled:opacity-40">Delete my account</button>
        </div>
        {note && <p role="alert" className="mt-2 text-sm text-warn-ink">{note}</p>}
      </Card>
    </main>
  );
}
