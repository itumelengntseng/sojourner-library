"use client";

// L27: "Find in this work", at the top of the reading room's Contents. The library answers with chapters and
// paragraph numbers (never text), only while the loan is open, or in the Keeper's proof copy. A tap jumps to the paragraph.
import Link from "next/link";
import { useState } from "react";
import { findAction } from "@/app/works/[slug]/read/actions";
import { findSummary, FIND_MARK_KEY, FIND_MAX_CHARS, type FindHit } from "@/lib/engine/find";

export function FindInWork({ slug, proof, base, here, onHere }: { slug: string; proof: boolean; base: string; here: number; onHere: (paragraph: number, query: string) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [hits, setHits] = useState<FindHit[]>([]);
  const [asked, setAsked] = useState("");
  // L30: the chapter a hit opens marks the words in that paragraph; the words go by this tab's session store, not the address
  const handOver = (h: FindHit) => { try { window.sessionStorage.setItem(FIND_MARK_KEY, JSON.stringify({ slug, position: h.position, paragraph: h.paragraph, query: asked })); } catch { /* private mode: no mark */ } };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setHits([]); setSaid("Looking…");
    const r = await findAction(slug, text, proof).catch(() => ({ ok: false as const, error: "That search didn't work. Try again." }));
    setBusy(false);
    if (!r.ok) { setSaid(r.error); return; }
    setSaid(findSummary(text, r.result)); setHits(r.result.hits); setAsked(text);
  };
  const where = (h: FindHit) => `${h.chapter} · paragraph ${h.paragraph + 1}${h.count > 1 ? ` · ${h.count} times` : ""}`;
  const item = "block w-full rounded px-2 py-1.5 text-left text-paper hover:bg-timber/40";
  return (
    <form role="search" aria-label="Find in this work" onSubmit={submit} className="mb-2 border-b border-timber-dark/60 px-2 pb-2">
      <label htmlFor="find-in-work" className="mb-1 block text-sandstone">Find in this work</label>
      <span className="flex gap-2">
        <input id="find-in-work" type="search" value={text} maxLength={FIND_MAX_CHARS} autoComplete="off" onChange={(e) => setText(e.target.value)}
          className="min-w-0 flex-1 rounded border border-sandstone/40 bg-ink/40 px-2 py-1 text-paper" />
        <button type="submit" disabled={busy} className="rounded border border-lamplight/50 px-2 py-1 uppercase tracking-wider text-lamplight hover:bg-timber/40">Find</button>
      </span>
      <p aria-live="polite" data-find-said className="mt-1 text-sandstone">{said}</p>
      {hits.length > 0 && (
        <ol data-find-hits className="mt-1">
          {hits.map((h) => (
            <li key={`${h.position}:${h.paragraph}`}>
              {h.position === here
                ? <button type="button" onClick={() => onHere(h.paragraph, asked)} className={item}>{where(h)} <span className="text-sandstone">· this chapter</span></button>
                : <Link href={`${base}?ch=${h.position}&para=${h.paragraph}`} onClick={() => handOver(h)} className={item}>{where(h)}</Link>}
            </li>
          ))}
        </ol>
      )}
    </form>
  );
}
