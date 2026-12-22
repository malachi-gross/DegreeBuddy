"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** A small popover: a button that opens a panel. Closes on Escape (focus returns to the button), on a click outside, and when focus leaves. */
export function Popover({ label, button, children, className = "", panelClass = "", variant = "secondary", title }: {
  label: string; button: ReactNode; children: (close: () => void) => ReactNode; className?: string; panelClass?: string; variant?: "secondary" | "ghost"; title?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const inPortal = (n: Node | null) => n instanceof Element && !!n.closest('[role="listbox"], [data-radix-popper-content-wrapper]');   // a dropdown opened from inside the panel
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node) && !inPortal(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("pointerdown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const look = variant === "ghost" ? "border-transparent text-ink-3 hover:border-ink/25 hover:bg-ink/5" : "border-ink bg-surface text-ink hover:bg-tint";
  return (
    <div ref={root} className={`relative ${className}`} onBlur={(e) => { const n = e.relatedTarget as Node | null; if (open && n && !root.current?.contains(n) && !(n instanceof Element && n.closest('[role="listbox"], [data-radix-popper-content-wrapper]'))) setOpen(false); }}>
      <button ref={btn} type="button" aria-label={label} title={title} aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="dialog" onClick={() => setOpen(!open)}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border-2 px-3 py-1.5 text-sm font-bold transition-colors ${look}`}>{button}</button>
      {open && <div id={id} className={`absolute right-0 z-40 mt-2 min-w-56 rounded-md border-2 border-ink bg-surface p-3 text-ink shadow-[5px_5px_0_var(--color-accent)] ${panelClass}`}>{children(() => { setOpen(false); btn.current?.focus(); })}</div>}
    </div>
  );
}

export interface MenuItem { label: string; icon?: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean; title?: string; divider?: boolean }

/** A menu of actions with arrow-key navigation. */
export function Menu({ label, button, items, title }: { label: string; button: ReactNode; items: MenuItem[]; title?: string }) {
  const list = useRef<HTMLDivElement>(null);
  const nav = (e: React.KeyboardEvent) => {
    const els = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
  };
  return (
    <Popover label={label} button={button} title={title} variant="secondary" panelClass="!p-1">
      {(close) => (
        <div ref={list} role="menu" aria-label={label} onKeyDown={nav} onFocus={() => undefined}>
          {items.map((it) => (
            <div key={it.label}>
              {it.divider && <hr className="my-1 border-ink/15" />}
              <button role="menuitem" disabled={it.disabled} title={it.title} onClick={() => { close(); it.onClick(); }}
                className={`flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-sm font-semibold hover:bg-tint focus-visible:bg-tint disabled:cursor-not-allowed disabled:opacity-40 ${it.danger ? "text-warn-ink" : ""}`}>
                {it.icon && <span aria-hidden className="grid w-4 place-items-center">{it.icon}</span>}{it.label}
              </button>
            </div>
          ))}
          <AutoFocus root={list} />
        </div>
      )}
    </Popover>
  );
}

function AutoFocus({ root }: { root: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => { root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus(); }, [root]);
  return null;
}
