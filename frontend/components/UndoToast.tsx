"use client";
import { Undo2, X } from "lucide-react";
import { useEffect, useRef } from "react";

const SHOWN_MS = 12_000;

/** "PSYC 101 removed. Undo". Goes away by itself, or as soon as the plan changes in another way (undoing then would lose that change). */
export default function UndoToast({ label, onUndo, onClose }: { label: string; onUndo: () => void; onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => { const t = setTimeout(() => close.current(), SHOWN_MS); return () => clearTimeout(t); }, [label]);
  return (
    <div role="status" className="fixed bottom-[4.75rem] left-4 z-30 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-lg border-2 border-ink bg-ink py-1.5 pl-4 pr-1.5 text-sm font-semibold text-on-ink md:bottom-6 md:left-6 print:hidden">
      <span className="min-w-0">{label}</span>
      <button onClick={onUndo} className="inline-flex items-center gap-1.5 rounded-md bg-surface px-3 py-1.5 font-bold text-ink hover:bg-tint"><Undo2 size={15} aria-hidden />Undo</button>
      <button onClick={onClose} aria-label="Dismiss" className="grid place-items-center rounded-md p-1.5 hover:bg-surface/20"><X size={16} /></button>
    </div>
  );
}
