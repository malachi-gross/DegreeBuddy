"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Me } from "./types";

/** The signed-in student, or null. Signed out is a normal answer, not an error. */
export function useMe() {
  return useQuery<Me | null>({ queryKey: ["me"], queryFn: api.session, staleTime: 60_000, retry: false });
}
