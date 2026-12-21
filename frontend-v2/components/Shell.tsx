"use client";
import { BookOpen, GraduationCap, LayoutGrid, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useSchool } from "@/app/providers";
import { useMe } from "@/lib/auth";
import AccountMenu from "./AccountMenu";

const NAV = [
  { href: "/plan", label: "Plan", Icon: LayoutGrid },
  { href: "/catalog", label: "Catalog", Icon: BookOpen },
  { href: "/programs", label: "Programs", Icon: GraduationCap },
];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { school, schools, chooseSchool, error, loading } = useSchool();
  const me = useMe();
  const canSwitch = schools.length > 1 && !me.data;
  const [dismissed, setDismissed] = useState(false);
  const draft = school?.published_edition?.status === "draft" && !dismissed;
  const isOn = (href: string) => path === href || path.startsWith(href + "/");
  return (
    <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip">
      <header className="flex items-center print:hidden gap-3 px-4 py-3 sm:px-8 sm:py-4">
        <Link href="/plan" className="flex shrink-0 items-center gap-2.5 text-xl font-bold">
          <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
            <rect width="30" height="30" rx="10" fill="var(--color-accent)" />
            <path d="M7 21 13 9l3.5 6.5L22 11" stroke="#0B2B40" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="max-[360px]:sr-only">Pathfinder</span>
        </Link>
        <nav aria-label="Main" className="ml-2 hidden gap-1 rounded-full bg-white p-1.5 shadow-[0_1px_2px_rgba(20,38,74,0.06)] md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isOn(n.href) ? "page" : undefined}
              className={`flex items-center gap-1.5 rounded-full px-4 py-2 font-medium transition-colors ${isOn(n.href) ? "bg-accent font-semibold text-accent-ink" : "text-ink-2 hover:bg-canvas"}`}>
              <n.Icon size={16} aria-hidden />{n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          {canSwitch && school ? (
            <select aria-label="School" value={school.slug} onChange={(e) => chooseSchool(e.target.value)} className="max-w-[10rem] truncate rounded-full bg-white px-3 py-2.5 text-sm font-semibold sm:max-w-none">
              {schools.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
            </select>
          ) : (
            <div className="hidden whitespace-nowrap rounded-full bg-white px-4 py-2.5 text-sm font-semibold lg:block">{school?.name ?? (loading ? "Loading…" : "No school")}</div>
          )}
          <AccountMenu />
        </div>
      </header>
      {draft && (
        <div role="status" className="mx-4 mb-2 print:hidden flex items-start gap-3 rounded-2xl bg-[#fff1e4] px-4 py-2 text-sm sm:mx-8">
          <p className="flex-1">Developer preview: this catalog edition has not been reviewed or published yet, so some requirements may be wrong or incomplete.</p>
          <button onClick={() => setDismissed(true)} aria-label="Dismiss notice" className="mt-0.5 rounded-full p-0.5 hover:bg-white/70"><X size={16} /></button>
        </div>
      )}
      {error && <div role="alert" className="mx-4 rounded-2xl bg-white px-4 py-3 text-warn-ink sm:mx-8">{error}</div>}
      <div className="min-w-0 flex-1 px-4 pb-24 sm:px-8 md:pb-10">{children}</div>
      <nav aria-label="Main (mobile)" className="print:hidden fixed inset-x-3 bottom-3 z-30 flex justify-around rounded-full bg-white/95 p-1.5 shadow-[0_8px_30px_rgba(20,38,74,0.18)] backdrop-blur md:hidden">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={isOn(n.href) ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold ${isOn(n.href) ? "bg-accent text-accent-ink" : "text-ink-2"}`}>
            <n.Icon size={18} aria-hidden />{n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
