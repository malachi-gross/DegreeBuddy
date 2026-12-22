"use client";
import * as RadixSelect from "@radix-ui/react-select";
import { ArrowLeftRight, Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

export interface Option<T extends string | number> { value: T; label: string; hint?: string; icon?: ReactNode }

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
