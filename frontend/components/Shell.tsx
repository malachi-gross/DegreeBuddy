"use client";
import { BookOpen, GraduationCap, LayoutGrid, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSchool } from "@/app/providers";
import { useMe } from "@/lib/auth";
import AccountMenu from "./AccountMenu";
import { WaypointD, Wordmark } from "./Brand";
import ThemeToggle from "./ThemeToggle";
import type { School } from "@/lib/types";
import { Select } from "./controls";

const NAV = [
  { href: "/plan", label: "My plan", short: "Plan", Icon: LayoutGrid },
  { href: "/catalog", label: "Courses", short: "Courses", Icon: BookOpen },
  { href: "/programs", label: "Majors & minors", short: "Majors", Icon: GraduationCap },
];

/** The school's own header: its color, its name, its monogram. Everything it shows comes from the school's theme (data). */
/** A school's logo (or monogram) on its own color, for pickers. */
function SchoolTile({ s }: { s: School }) {
  const t = s.theme;
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg" style={{ background: t.accent, color: t.on_accent }}>
      {t.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={t.logo} alt="" className="size-7 object-contain" />
      ) : <b className="font-display text-lg">{t.monogram ?? s.name[0]}</b>}
    </span>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { school, schools, chooseSchool, error, editionInfo } = useSchool();
  const me = useMe();
  const canSwitch = schools.length > 1 && !me.data;
  const edition = editionInfo ?? school?.published_edition ?? null;
  const noticeKey = edition ? `degreebuddy.notice.${edition.id}` : null;
  const [dismissed, setDismissed] = useState(true);              // hidden until we know, so it never flashes for someone who already dismissed it
  useEffect(() => { try { setDismissed(!!noticeKey && localStorage.getItem(noticeKey) === "1"); } catch { setDismissed(false); } }, [noticeKey]);
  const dismiss = () => { setDismissed(true); try { if (noticeKey) localStorage.setItem(noticeKey, "1"); } catch { /* not saved */ } };
  const draft = edition?.status === "draft" && !dismissed;
  const theme = school?.theme ?? {};
  const name = theme.short_name ?? school?.name ?? "DegreeBuddy";
  const mono = theme.monogram ?? name[0];
  const isOn = (href: string) => path === href || path.startsWith(href + "/");
  if (path === "/admin") return <>{children}</>;      // the review desk needs the whole window
  return (
    <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip">
      {path === "/" ? (
        <header className="landing-header text-accent-ink print:hidden">
          <div className="flex h-16 items-center gap-3 px-4 sm:h-[88px] sm:px-8">
            <Link href="/" aria-label="DegreeBuddy home"><Wordmark size={44} ink="var(--color-accent-ink)" paper="var(--color-accent)" tint="var(--landing-deep)" className="[&>b]:text-[28px] sm:[&>b]:text-[34px]" /></Link>
            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3"><ThemeToggle /><AccountMenu /></div>
          </div>
        </header>
      ) : (
      <header className="bg-gradient-to-r from-accent to-[color-mix(in_srgb,var(--color-accent)_78%,black)] text-accent-ink print:hidden">
        <div className="flex h-16 items-center gap-3 px-4 sm:h-[88px] sm:gap-5 sm:px-8">
          {!school ? (
            <span aria-hidden className="h-10 w-28 shrink-0 sm:h-14 sm:w-40" />   /* no school yet: keep the space, show nothing (no flash of a placeholder name or letter) */
          ) : (
            <div className="flex min-w-0 items-center gap-3 sm:gap-5">
              <Link href="/plan" className="flex min-w-0 items-center gap-3" aria-label={`${name} degree planner, home`}>
                {theme.logo && theme.logo_kind === "wordmark" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={theme.logo} alt="" aria-hidden className="h-10 w-auto shrink-0 rounded-md bg-white px-2.5 py-1 sm:h-14 sm:px-3" />
                ) : theme.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={theme.logo} alt="" aria-hidden className="h-10 w-auto shrink-0 sm:h-14" />
                ) : (
                  <>
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md border-[3px] border-current font-display text-xl font-bold sm:size-14 sm:text-3xl">{mono}</span>
                    <b className="truncate font-display text-2xl font-bold sm:text-[34px]">{name}</b>
                  </>
                )}
              </Link>
              <span aria-hidden className="h-9 w-0.5 shrink-0 rounded-full bg-current opacity-40 sm:h-12" />
              <Link href="/" aria-label="DegreeBuddy home" className="shrink-0">
                <span className="hidden sm:block"><Wordmark size={50} ink="var(--color-accent-ink)" paper="var(--color-accent)" tint={theme.deep} /></span>
                <WaypointD body="var(--color-accent-ink)" paper="var(--color-accent)" accent={theme.deep ?? "var(--color-deep)"} className="h-10 w-auto sm:hidden" />
              </Link>
            </div>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            {canSwitch && school && (
              <Select tone="band" label="Change school" iconOnlyOnPhone className="max-w-[8.5rem]" value={school.slug} onChange={chooseSchool}
                options={schools.map((s) => ({ value: s.slug, label: s.theme.short_name ?? s.name, hint: s.theme.short_name ? s.name : undefined, icon: <SchoolTile s={s} /> }))} />
            )}
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
        <nav aria-label="Main" className="hidden gap-1 bg-black/15 px-8 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isOn(n.href) ? "page" : undefined}
              className={`border-b-4 px-5 py-3 font-bold transition-opacity ${isOn(n.href) ? "border-current opacity-100" : "border-transparent opacity-75 hover:opacity-100"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      )}
      {draft && (
        <div role="status" className="flex items-start gap-3 border-b border-ink/10 bg-tint px-4 py-2 text-[13px] print:hidden sm:px-8">
          <b className="mt-px shrink-0 rounded bg-deep px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">PREVIEW</b>
          <p className="flex-1">Unreviewed catalog edition: some requirements may be wrong or incomplete.</p>
          <button onClick={dismiss} aria-label="Dismiss notice" className="rounded p-0.5 hover:bg-ink/10"><X size={16} /></button>
        </div>
      )}
      {error && <div role="alert" className="mx-4 mt-3 rounded-lg bg-surface px-4 py-3 text-warn-ink shadow-card sm:mx-8">{error}</div>}
      <div className="min-w-0 flex-1 px-4 pb-24 pt-6 sm:px-8 md:pb-10">{children}</div>
      <footer className="px-4 pb-24 text-xs text-ink-2 print:hidden sm:px-8 md:pb-8">
        DegreeBuddy is an independent planning tool and is not affiliated with or endorsed by {school?.name ?? "any school"}. Results are computed from the published catalog and are not an official degree audit; confirm with your advisor.
      </footer>
      <nav aria-label="Main (mobile)" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t-2 border-ink bg-surface p-1.5 print:hidden md:hidden">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={isOn(n.href) ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-md py-1.5 text-[11px] font-bold ${isOn(n.href) ? "bg-accent text-accent-ink" : "text-ink-2"}`}>
            <n.Icon size={18} aria-hidden />{n.short}
          </Link>
        ))}
      </nav>
    </div>
  );
}
