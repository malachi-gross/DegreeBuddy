"use client";
import { useEffect } from "react";

/** Sets the browser tab title ("COMP 110 · UNC") so several open tabs can be told apart. Pass the school's short name last. */
export function useTitle(page: string | null | undefined, school?: string | null) {
  useEffect(() => {
    document.title = [page, school].filter(Boolean).join(" · ") || "DegreeBuddy";
  }, [page, school]);
}
