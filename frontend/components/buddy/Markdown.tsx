import Link from "next/link";
import { Fragment } from "react";

const CODE = /\b([A-Z]{3,4} \d{3}[A-Z]{0,2})\b/g;

/** Inline: **bold**, `code`, and course codes (COMP 210) that link to the catalog. */
function inline(text: string, keyBase: string) {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  text.split(re).forEach((seg, i) => {
    if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) { out.push(<strong key={`${keyBase}b${i}`}>{courses(seg.slice(2, -2), `${keyBase}b${i}`)}</strong>); return; }
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) { out.push(<code key={`${keyBase}c${i}`} className="rounded bg-ink/10 px-1 py-0.5 text-[0.9em]">{seg.slice(1, -1)}</code>); return; }
    out.push(<Fragment key={`${keyBase}t${i}`}>{courses(seg, `${keyBase}t${i}`)}</Fragment>);
  });
  return out;
}
function courses(text: string, key: string) {
  const parts: React.ReactNode[] = [];
  let last = 0, m: RegExpExecArray | null;
  CODE.lastIndex = 0;
  while ((m = CODE.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<Link key={`${key}-${m.index}`} href={`/catalog/${encodeURIComponent(m[1])}`} className="font-semibold underline decoration-ink/30 underline-offset-2 hover:decoration-ink">{m[1]}</Link>);
    last = m.index + m[1].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** A small, safe markdown subset: paragraphs, bullet and numbered lists, bold, code. Anything else shows as plain text. */
export default function Markdown({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/);
  return (
    <div className="space-y-2.5">
      {blocks.map((b, bi) => {
        const lines = b.split("\n").filter((l) => l.trim() !== "");
        if (!lines.length) return null;
        const bullets = lines.every((l) => /^\s*[-*•]\s+/.test(l)), numbered = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
        if (bullets || numbered) {
          const Tag = numbered ? "ol" : "ul";
          return (
            <Tag key={bi} className={`space-y-1 pl-5 ${numbered ? "list-decimal" : "list-disc"} marker:text-ink-3`}>
              {lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""), `${bi}-${li}`)}</li>)}
            </Tag>
          );
        }
        const h = lines.length === 1 && /^#{1,3}\s+/.test(lines[0]);
        if (h) return <p key={bi} className="font-display text-[15px] font-bold">{inline(lines[0].replace(/^#{1,3}\s+/, ""), `${bi}`)}</p>;
        return <p key={bi}>{lines.map((l, li) => <Fragment key={li}>{li > 0 && <br />}{inline(l, `${bi}-${li}`)}</Fragment>)}</p>;
      })}
    </div>
  );
}
