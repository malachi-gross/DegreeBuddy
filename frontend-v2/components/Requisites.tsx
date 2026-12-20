import Link from "next/link";
import type { ReqNode } from "@/lib/types";

function Node({ n }: { n: ReqNode }) {
  if (n.type === "course") {
    return <li><Link href={`/catalog/${encodeURIComponent(n.code!)}`} className="font-semibold underline-offset-2 hover:underline">{n.code}</Link>
      {n.min_grade ? ` (grade ${n.min_grade} or better)` : ""}{(n as { timing?: string }).timing === "concurrent_ok" ? " (may be taken at the same time)" : ""}</li>;
  }
  if (n.type === "condition" || n.type === "select") return <li>{n.text ?? "A pool of courses (see catalog text)"}</li>;
  const head = n.type === "any_of" ? "One of:" : n.type === "n_of" ? `At least ${n.n} of:` : "All of:";
  return <li>{head}<ul className="ml-4 mt-1 list-disc space-y-1">{(n.children ?? []).map((c, i) => <Node key={i} n={c} />)}</ul></li>;
}

export default function Requisites({ root }: { root: ReqNode }) {
  return <ul className="list-none space-y-1"><Node n={root} /></ul>;
}
