"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSchool } from "@/app/providers";
import AccountMenu from "./AccountMenu";

const NAV = [{ href: "/plan", label: "Plan" }, { href: "/catalog", label: "Catalog" }, { href: "/programs", label: "Programs" }];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { school, error, loading } = useSchool();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-8">
        <Link href="/plan" className="flex items-center gap-2.5 text-xl font-bold">
          <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
            <rect width="30" height="30" rx="10" fill="var(--color-accent)" />
            <path d="M7 21 13 9l3.5 6.5L22 11" stroke="#0B2B40" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Pathfinder
        </Link>
        <nav aria-label="Main" className="ml-2 flex gap-1.5 rounded-full bg-white p-1.5">
          {NAV.map((n) => {
            const on = path === n.href || path.startsWith(n.href + "/");
            return (
              <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined}
                className={`rounded-full px-4 py-2 font-medium ${on ? "bg-accent font-semibold text-accent-ink" : "text-ink-2 hover:bg-canvas"}`}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="rounded-full bg-white px-4 py-2.5 text-sm font-semibold">{school?.name ?? (loading ? "Loading…" : "No school")}</div>
          <AccountMenu />
        </div>
      </header>
      {school?.published_edition?.status === "draft" && (
        <div role="status" className="mx-5 mb-2 rounded-2xl bg-[#fff1e4] px-4 py-2 text-sm sm:mx-8">
          Developer preview: this catalog edition has not been reviewed or published yet, so some requirements may be wrong or incomplete.
        </div>
      )}
      {error && <div role="alert" className="mx-5 rounded-2xl bg-white px-4 py-3 text-warn-ink sm:mx-8">{error}</div>}
      <div className="flex-1 px-5 pb-10 sm:px-8">{children}</div>
    </div>
  );
}
