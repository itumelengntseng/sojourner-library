"use client";

// L27: "Find in this work", at the top of the reading room's Contents. The library answers with chapters and
// paragraph numbers (never text), only while the loan is open, or in the Keeper's proof copy. A tap jumps to the paragraph.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { findAction } from "@/app/works/[slug]/read/actions";
import { findSummary, groupFindHits, keepRecentFind, makeFindRun, parseRecentFinds, FIND_MARK_KEY, FIND_MAX_CHARS, FIND_RUN_KEY, RECENT_FINDS_KEY, type FindHit, type FindResult } from "@/lib/engine/find";

const readRecent = () => { try { return parseRecentFinds(window.localStorage.getItem(RECENT_FINDS_KEY)); } catch { return []; } };
const writeRecent = (list: string[]) => { try { if (list.length) window.localStorage.setItem(RECENT_FINDS_KEY, JSON.stringify(list)); else window.localStorage.removeItem(RECENT_FINDS_KEY); } catch { /* private mode */ } };

export function FindInWork({ slug, proof, base, here, onHere }: { slug: string; proof: boolean; base: string; here: number; onHere: (paragraph: number, query: string) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [hits, setHits] = useState<FindHit[]>([]);
  const [byChapter, setByChapter] = useState<FindResult["byChapter"]>([]);
  const [asked, setAsked] = useState("");
  // L39: "This chapter only" looks just in the chapter open in the reading room (nothing saved)
  const [onlyHere, setOnlyHere] = useState(false);
  // L32: the reader's last five searches, kept only in this browser (never sent to the library)
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(readRecent()); }, []);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  // L30: the chapter a hit opens marks the words in that paragraph; the words go by this tab's session store, not the address
  const handOver = (h: FindHit) => { try { window.sessionStorage.setItem(FIND_MARK_KEY, JSON.stringify({ slug, position: h.position, paragraph: h.paragraph, query: asked })); } catch { /* private mode: no mark */ } };
  // L35: the run of found places, so the reading room can step Previous / Next through them (this tab only)
  const saveRun = (i: number) => { try { const r = makeFindRun(slug, asked, hits, i); if (r) window.sessionStorage.setItem(FIND_RUN_KEY, JSON.stringify(r)); } catch { /* private mode: no stepping */ } };
  // L42: "Step through these" runs the found places over one chapter's listed places, from its first (no new search)
  const stepChapter = (list: FindHit[]) => {
    const first = list[0];
    try { const r = makeFindRun(slug, asked, list, 0); if (r) window.sessionStorage.setItem(FIND_RUN_KEY, JSON.stringify(r)); } catch { /* private mode: no stepping */ }
    if (first.position === here) { onHere(first.paragraph, asked); return; }
    handOver(first);
    router.push(`${base}?ch=${first.position}&para=${first.paragraph}`);
  };
  const search = async (words: string) => {
    setBusy(true); setHits([]); setByChapter([]); setSaid("Looking…");
    const r = await findAction(slug, words, proof, onlyHere ? here : undefined).catch(() => ({ ok: false as const, error: "That search didn't work. Try again." }));
    setBusy(false);
    if (!r.ok) { setSaid(r.error); return; }
    setSaid(findSummary(words, r.result)); setHits(r.result.hits); setByChapter(r.result.byChapter ?? []); setAsked(words);
    const kept = keepRecentFind(readRecent(), words); writeRecent(kept); setRecent(kept);
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); void search(text); };
  // L40: the chapter heads the group; each line still names it to screen readers
  const where = (h: FindHit) => <><span className="sr-only">{h.chapter} · </span>paragraph {h.paragraph + 1}{h.count > 1 ? ` · ${h.count} times` : ""}</>;
  const item = "block w-full rounded px-2 py-1.5 text-left text-paper hover:bg-timber/40";
  return (
    <form role="search" aria-label="Find in this work" onSubmit={submit} className="mb-2 border-b border-timber-dark/60 px-2 pb-2">
      <label htmlFor="find-in-work" className="mb-1 block text-sandstone">Find in this work</label>
      <span className="flex gap-2">
        <input ref={input} id="find-in-work" type="search" aria-keyshortcuts="/" value={text} maxLength={FIND_MAX_CHARS} autoComplete="off" onChange={(e) => setText(e.target.value)}
          className="min-w-0 flex-1 rounded border border-sandstone/40 bg-ink/40 px-2 py-1 text-paper" />
        <button type="submit" disabled={busy} className="rounded border border-lamplight/50 px-2 py-1 uppercase tracking-wider text-lamplight hover:bg-timber/40">Find</button>
      </span>
      <label className="mt-1 flex items-center gap-2 text-sandstone">
        <input type="checkbox" data-find-only-here checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} className="h-4 w-4 accent-lamplight" />
        This chapter only
      </label>
      {recent.length > 0 && (
        <p data-find-recent className="mt-1 flex flex-wrap items-center gap-1 text-sandstone">
          <span>Recent:</span>
          {recent.map((q) => (
            <button key={q} type="button" onClick={() => { setText(q); void search(q); }} className="max-w-full truncate rounded border border-sandstone/40 px-1.5 py-0.5 normal-case text-paper hover:bg-timber/40">{q}</button>
          ))}
          <button type="button" onClick={() => { writeRecent([]); setRecent([]); input.current?.focus(); }} className="px-1 underline underline-offset-2">Clear<span className="sr-only"> recent searches</span></button>
        </p>
      )}
      <p aria-live="polite" data-find-said className="mt-1 text-sandstone">{said}</p>
      {hits.length > 0 && (
        <div data-find-hits className="mt-1">
          {groupFindHits({ hits, byChapter }).map((g) => (
            <div key={g.position} data-find-group>
              <p id={`find-group-${g.position}`} className="mt-1 px-2 font-mono text-[0.7rem] uppercase tracking-wider text-sandstone">{g.chapter} · {g.paragraphs} paragraph{g.paragraphs === 1 ? "" : "s"}</p>
              {g.hits.length > 1 && (
                <button type="button" data-find-step onClick={() => stepChapter(g.hits.map((x) => x.hit))} className="mx-2 mt-1 rounded border border-lamplight/50 px-2 py-0.5 text-lamplight hover:bg-timber/40">
                  Step through these<span className="sr-only"> {g.hits.length} places in {g.chapter}</span>
                </button>
              )}
              <ol aria-labelledby={`find-group-${g.position}`}>
                {g.hits.map(({ hit: h, index: i }) => (
                  <li key={`${h.position}:${h.paragraph}`}>
                    {h.position === here
                      ? <button type="button" onClick={() => { saveRun(i); onHere(h.paragraph, asked); }} className={item}>{where(h)} <span className="text-sandstone">· this chapter</span></button>
                      : <Link href={`${base}?ch=${h.position}&para=${h.paragraph}`} onClick={() => { handOver(h); saveRun(i); }} className={item}>{where(h)}</Link>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
