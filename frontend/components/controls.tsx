"use client";
import * as RadixSelect from "@radix-ui/react-select";
import { ArrowLeftRight, Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

export interface Option<T extends string | number> { value: T; label: string; hint?: string; icon?: ReactNode; short?: string }   // short: what the closed button shows instead of the full label

/** Custom dropdown (Radix Select: keyboard, type-ahead, screen-reader labels). Values may be strings or numbers.
 *  `tone="band"` is for use on the school-colored header. */
const EMPTY = "__empty__";          // Radix treats "" as "nothing selected", so an empty-string option travels under this key
const keyOf = (v: string | number) => (String(v) === "" ? EMPTY : String(v));

export function Select<T extends string | number>({ value, onChange, options, label, prefix, tone = "field", className = "", disabled, iconOnlyOnPhone, icon }: {
  value: T; onChange: (v: T) => void; options: Option<T>[]; label: string; prefix?: ReactNode; tone?: "field" | "band"; className?: string; disabled?: boolean;
  iconOnlyOnPhone?: boolean;
  icon?: ReactNode;               // draw only this icon in the trigger (the value stays available to screen readers)      // below the sm breakpoint show a switch icon instead of the selected value (the value is already on screen elsewhere)
}) {
  const byKey = new Map(options.map((o) => [keyOf(o.value), o.value]));
  const trigger = icon ? "border-transparent bg-transparent text-ink hover:bg-ink/10" : tone === "band"
    ? "border-accent-ink/40 bg-transparent text-accent-ink hover:bg-accent-ink/10"
    : "border-ink bg-surface text-ink hover:bg-tint";
  return (
    <RadixSelect.Root value={keyOf(value)} onValueChange={(k) => onChange(byKey.get(k) as T)} disabled={disabled}>
      <RadixSelect.Trigger aria-label={label}
        className={`inline-flex min-w-0 items-center gap-2 rounded-md border-2 px-3 py-1.5 text-sm font-bold transition-colors disabled:opacity-40 data-[placeholder]:text-ink-2 ${trigger} ${className}`}>
        {icon && <span aria-hidden className="grid place-items-center">{icon}</span>}
        {iconOnlyOnPhone && <ArrowLeftRight size={16} aria-hidden className="sm:hidden" />}
        {prefix && <span className="shrink-0 text-xs font-bold uppercase tracking-wide opacity-70">{prefix}</span>}
        <span className={`min-w-0 truncate ${icon ? "sr-only" : iconOnlyOnPhone ? "max-sm:hidden" : ""}`}><RadixSelect.Value /></span>
        <RadixSelect.Icon className={`shrink-0 ${icon ? "hidden" : iconOnlyOnPhone ? "max-sm:hidden" : ""}`}><ChevronDown size={15} aria-hidden /></RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content position="popper" sideOffset={6} align="start" collisionPadding={12}
          className="z-[100] max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-md border-2 border-ink bg-surface text-ink shadow-[5px_5px_0_var(--color-accent)]">
          <RadixSelect.Viewport className="p-1">
            {options.map((o) => (
              <RadixSelect.Item key={keyOf(o.value)} value={keyOf(o.value)}
                className="relative flex cursor-pointer select-none items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold data-[highlighted]:bg-tint data-[highlighted]:shadow-[inset_0_0_0_2px_var(--color-ink)] data-[state=checked]:font-bold">
                {o.icon}
                <span className="min-w-0 flex-1"><RadixSelect.ItemText>{o.label}</RadixSelect.ItemText>{o.hint && <span className="block text-xs font-normal text-ink-2">{o.hint}</span>}</span>
                <RadixSelect.ItemIndicator className="ml-auto shrink-0"><Check size={15} aria-hidden /></RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}

/** A dropdown with a search box, for long lists (157 subjects, 30 requirement tags). Type to narrow, arrow keys and Enter to choose, Escape to close.
 *  Same look and props as `Select`; the list stays short on screen because only the matches are drawn. */
export function SearchSelect<T extends string | number>({ value, onChange, options, label, prefix, className = "", placeholder = "Search…", multi, allLabel = "Any" }: {
  value: T; onChange: (v: T) => void; options: Option<T>[]; label: string; prefix?: ReactNode; className?: string; placeholder?: string;
  /** Several choices at once: `values` are the ones ticked, `onChange` toggles one, `onClear` empties them; the panel stays open while picking. `value`/`options` still work as before for the single-choice use. */
  multi?: { values: T[]; onClear: () => void }; allLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [flip, setFlip] = useState(false);          // open toward the left when the button is near the right edge of the screen
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t) || o.hint?.toLowerCase().includes(t)) : options;
  }, [options, q]);
  const current = options.find((o) => o.value === value);
  const ticked = multi?.values ?? [];
  const isOn = (o: Option<T>) => (multi ? ticked.includes(o.value) : o.value === value);
  const summary = !multi ? (current?.short ?? current?.label ?? "")
    : ticked.length === 0 ? allLabel
    : ticked.length === 1 ? (() => { const o = options.find((x) => x.value === ticked[0]); return o?.short ?? o?.label ?? String(ticked[0]); })()
    : `${ticked.length} selected`;
  const close = (refocus = true) => { setOpen(false); setQ(""); if (refocus) btn.current?.focus(); };
  useEffect(() => { setHi(0); }, [q, open]);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  useEffect(() => { list.current?.children[hi]?.scrollIntoView({ block: "nearest" }); }, [hi]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false); };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);
  const pick = (o: Option<T>) => { onChange(o.value); if (!multi) close(); };
  return (
    <div ref={root} className="relative min-w-0">
      <button ref={btn} type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => { if (open) close(); else { const r = btn.current?.getBoundingClientRect(); setFlip(!!r && r.left + 330 > window.innerWidth); setOpen(true); } }}
        className={`inline-flex min-w-0 max-w-full items-center gap-2 rounded-md border-2 border-ink bg-surface px-3 py-1.5 text-sm font-bold text-ink transition-colors hover:bg-tint ${className}`}>
        {prefix && <span className="shrink-0 text-xs font-bold uppercase tracking-wide opacity-70">{prefix}</span>}
        <span className="min-w-0 truncate">{summary}</span><ChevronDown size={15} aria-hidden className="shrink-0" />
      </button>
      {open && (
        <div className={`absolute ${flip ? "right-0" : "left-0"} top-full z-[100] mt-1.5 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-md border-2 border-ink bg-surface text-ink shadow-[5px_5px_0_var(--color-accent)]`}>
          <div className="flex items-center gap-2 border-b-2 border-ink/15 px-3 py-2"><Search size={15} aria-hidden className="shrink-0 text-ink-2" />
            <input ref={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={`Search ${label}`} role="combobox" aria-expanded aria-controls={id} aria-activedescendant={shown[hi] ? `${id}-${hi}` : undefined}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, shown.length - 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
                else if (e.key === "Enter") { e.preventDefault(); if (shown[hi]) pick(shown[hi]); }
                else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
              }}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:!outline-none" /></div>
          <ul ref={list} id={id} role="listbox" aria-multiselectable={multi ? true : undefined} aria-label={label} className="max-h-72 overflow-y-auto p-1">
            {shown.map((o, i) => (
              <li key={String(o.value)} id={`${id}-${i}`} role="option" aria-selected={isOn(o)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(o)} onMouseMove={() => setHi(i)}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold ${i === hi ? "bg-tint shadow-[inset_0_0_0_2px_var(--color-ink)]" : ""} ${isOn(o) ? "font-bold" : ""}`}>
                <span className="min-w-0 flex-1">{o.label}{o.hint && <span className="block text-xs font-normal text-ink-2">{o.hint}</span>}</span>
                {isOn(o) && <Check size={15} aria-hidden className="shrink-0" />}
              </li>
            ))}
            {shown.length === 0 && <li className="px-3 py-3 text-sm text-ink-2">No match for “{q}”.</li>}
          </ul>
          {multi && (
            <div className="flex items-center justify-between gap-3 border-t-2 border-ink/15 px-3 py-2 text-sm">
              <span className="text-ink-2">{ticked.length ? `${ticked.length} selected` : "Pick as many as you like"}</span>
              <span className="flex gap-3 font-semibold">
                {ticked.length > 0 && <button type="button" onClick={multi.onClear} className="underline">Clear</button>}
                <button type="button" onClick={() => close()} className="underline">Done</button>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Custom checkbox on top of a real (visually hidden) input, so it keeps native semantics and keyboard behavior. */
export function Checkbox({ checked, onChange, children, className = "" }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; className?: string }) {
  return (
    <label className={`inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold ${className}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded border-2 border-ink bg-surface text-on-ink transition-colors peer-checked:bg-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100">
        <Check size={14} strokeWidth={3.5} />
      </span>
      {children}
    </label>
  );
}

/** One option of a radio group, drawn as a selectable row. Keeps the native input for keyboard and screen readers. */
export function RadioRow({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border-2 px-3.5 py-2.5 transition-colors ${checked ? "border-ink bg-tint" : "border-transparent bg-canvas hover:border-ink/40"}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      <span aria-hidden className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 border-ink bg-surface [&>i]:scale-0 peer-checked:[&>i]:scale-100">
        <i className="block size-2.5 rounded-full bg-ink transition-transform" />
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}
