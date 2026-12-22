"use client";
import { useEffect, useRef, type RefObject } from "react";

/** Dialog behaviour: Escape closes it from anywhere, focus moves into it when it opens, and returns to whatever opened it when it closes. */
export function useDialog(onClose: () => void, panel?: RefObject<HTMLElement | null>) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel?.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close.current(); } };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); if (opener && document.contains(opener)) opener.focus(); };
  }, [panel]);
}
