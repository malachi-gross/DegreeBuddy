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
  if (!me.data) return <Link href="/signin" className="rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-white">Sign in</Link>;
  const out = async () => { await api.logout().catch(() => {}); qc.setQueryData(["me"], null); qc.removeQueries({ queryKey: ["plans"] }); router.push("/plan"); };
  return (
    <details className="relative">
      <summary className="block max-w-[11rem] cursor-pointer list-none truncate rounded-full bg-white px-4 py-2.5 text-sm font-semibold sm:max-w-xs" aria-label="Account menu">{me.data.email}</summary>
      <div className="absolute right-0 z-20 mt-2 w-56 rounded-2xl bg-white p-2 shadow-lg">
        <Link href="/account" className="block rounded-xl px-3 py-2 text-sm hover:bg-canvas">Account</Link>
        <button onClick={out} className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-canvas">Sign out</button>
      </div>
    </details>
  );
}
