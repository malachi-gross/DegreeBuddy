"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";

export default function AccountMenu() {
  const me = useMe();
  const qc = useQueryClient();
  const router = useRouter();
  if (me.isLoading) return null;
  if (!me.data) return <Link href="/signin" className="whitespace-nowrap rounded-md bg-accent-ink px-4 py-2 text-sm font-bold text-accent">Sign in</Link>;
  const out = async () => { await api.logout().catch(() => {}); qc.setQueryData(["me"], null); qc.removeQueries({ queryKey: ["plans"] }); router.push("/plan"); };
  return (
    <details className="relative">
      <summary className="flex max-w-[11rem] cursor-pointer list-none items-center gap-2 rounded-full border-2 border-accent-ink/40 py-1 pl-1 pr-3 text-sm font-bold hover:bg-accent-ink/10 sm:max-w-xs" aria-label={`Account menu for ${me.data.email}`}>
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-ink text-xs font-bold uppercase text-accent">{me.data.email[0]}</span>
        <span className="hidden min-w-0 truncate sm:block">{me.data.email}</span>
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-56 rounded-md border-2 border-ink bg-surface p-1 text-ink shadow-[5px_5px_0_var(--color-accent)]">
        <Link href="/account" className="block rounded px-3 py-2 text-sm font-semibold hover:bg-tint">Account</Link>
        {me.data.admin && <Link href="/admin" className="block rounded px-3 py-2 text-sm font-semibold hover:bg-tint">Catalog review</Link>}
        <button onClick={out} className="block w-full rounded px-3 py-2 text-left text-sm font-semibold hover:bg-tint">Sign out</button>
      </div>
    </details>
  );
}
