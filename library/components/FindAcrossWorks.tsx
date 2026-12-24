"use client";

// L28: the Writer's Room's "Find across your works": every place a word or phrase stands, with its sentence,
// each opening that chapter at the paragraph in the proof copy.
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { findAcrossWorksAction } from "@/app/writers-room/actions";
import { FIND_MARK_KEY, FIND_MAX_CHARS, FIND_RUN_KEY, keepRecentFind, parseRecentFinds, ROOM_RECENT_FINDS_KEY, roomFindChapters, roomFindCsv, roomFindRun, roomFindFilename, roomFindPerWork, roomFindSummary, type RoomFindResult } from "@/lib/engine/find";

// L45: the last five searches, kept only in this browser (never on the server), apart from the reading room's
const readRecent = () => { try { return parseRecentFinds(window.localStorage.getItem(ROOM_RECENT_FINDS_KEY)); } catch { return []; } };
const writeRecent = (list: string[]) => { try { if (list.length) window.localStorage.setItem(ROOM_RECENT_FINDS_KEY, JSON.stringify(list)); else window.localStorage.removeItem(ROOM_RECENT_FINDS_KEY); } catch { /* private mode */ } };

export function FindAcrossWorks({ works = [] }: { works?: { slug: string; title: string; chapters?: { position: number; title: string }[] }[] }) {
  const [text, setText] = useState("");
  const [work, setWork] = useState("");
  const [chapter, setChapter] = useState("");  // L36: one chapter of the chosen work ("": every chapter)
  const chapters = works.find((w) => w.slug === work)?.chapters ?? [];
  const [shared, setShared] = useState(false);  // L46: only the works readers can meet, when looking in every work
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [found, setFound] = useState<{ query: string; result: RoomFindResult } | null>(null);
  const lines = found?.result.lines ?? [];
  const byChapter = found ? roomFindChapters(found.result) : [];  // L43: where the words gather, chapter by chapter
  const saidRef = useRef<HTMLParagraphElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(readRecent()); }, []);
  const search = async (q: string, inWork: string, inChapter: string) => {
    setBusy(true); setFound(null); setSaid("Looking…");
    const r = await findAcrossWorksAction(q, inWork, inChapter === "" ? "" : Number(inChapter), shared && !inWork).catch(() => ({ ok: false as const, error: "That search didn't work. Try again." }));
    setBusy(false);
    if (!r.ok) { setSaid(r.error); return; }
    setSaid(roomFindSummary(q, r.result)); setFound({ query: q, result: r.result });
    const kept = keepRecentFind(readRecent(), q); writeRecent(kept); setRecent(kept);
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); void search(text, work, chapter); };
  // L44: a chapter count searches the same words again in just that work and chapter, with both pickers set to it
  const lookIn = (slug: string, position: number) => {
    if (!found || busy) return;
    const q = found.query;
    setText(q); setWork(slug); setChapter(String(position));
    saidRef.current?.focus();
    void search(q, slug, String(position));
  };
  // L29: the lines on screen as a spreadsheet file, made here from what the search returned (nothing is asked twice)
  const download = () => {
    if (!found) return;
    const name = roomFindFilename(found.query, new Date());
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([roomFindCsv(found.query, found.result)], { type: "text/csv;charset=utf-8" }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    setSaid(`Downloaded ${name}: ${found.result.lines.length} line${found.result.lines.length === 1 ? "" : "s"}.`);
  };
  // L38: opening a line starts the proof copy's found places over that work's lines, and marks the words there
  // (this tab only, by its session store; the words never go into the address)
  const handOver = (i: number) => {
    if (!found) return;
    try {
      const run = roomFindRun(found.query, found.result.lines, i), l = found.result.lines[i];
      if (run) window.sessionStorage.setItem(FIND_RUN_KEY, JSON.stringify(run));
      window.sessionStorage.setItem(FIND_MARK_KEY, JSON.stringify({ slug: l.slug, position: l.position, paragraph: l.paragraph, query: found.query }));
    } catch { /* private mode: the place still opens */ }
  };
  return (
    <form role="search" aria-label="Find across your works" onSubmit={submit} className="font-sans text-sm">
      <label htmlFor="find-in" className="block text-xs uppercase tracking-wider text-sandstone">Look in</label>
      <span className="mb-3 mt-1 flex flex-wrap items-center gap-2">
        <select id="find-in" value={work} onChange={(e) => { setWork(e.target.value); setChapter(""); }} className="min-w-0 max-w-full rounded border border-sandstone/40 bg-ink/40 px-2 py-1.5 text-paper">
          <option value="">Every work</option>
          {works.map((w) => <option key={w.slug} value={w.slug}>{w.title}</option>)}
        </select>
        {/* L36: narrow the chosen work to one chapter, for checking a word in a chapter being revised */}
        {chapters.length > 1 && (
          <>
            <label htmlFor="find-chapter" className="sr-only">Chapter</label>
            <select id="find-chapter" data-room-find-chapter value={chapter} onChange={(e) => setChapter(e.target.value)} className="min-w-0 max-w-full rounded border border-sandstone/40 bg-ink/40 px-2 py-1.5 text-paper">
              <option value="">Every chapter</option>
              {chapters.map((c) => <option key={c.position} value={String(c.position)}>{c.title}</option>)}
            </select>
          </>
        )}
      </span>
      {/* L46: leave out drafts kept for the Keeper alone */}
      {work === "" && (
        <label className="mb-3 flex items-center gap-2 text-sandstone">
          <input type="checkbox" data-room-find-shared checked={shared} onChange={(e) => setShared(e.target.checked)} className="h-4 w-4 accent-lamplight" />
          Only works shared with readers
        </label>
      )}
      <label htmlFor="find-across" className="block text-xs uppercase tracking-wider text-sandstone">Word or phrase</label>
      <span className="mt-1 flex gap-2">
        <input ref={inputRef} id="find-across" type="search" value={text} maxLength={FIND_MAX_CHARS} autoComplete="off" onChange={(e) => setText(e.target.value)}
          className="min-w-0 flex-1 rounded border border-sandstone/40 bg-ink/40 px-2 py-1.5 text-paper" />
        <button type="submit" disabled={busy} className="rounded bg-lamplight px-3 py-1.5 font-semibold text-ink hover:bg-ember">Find</button>
      </span>
      {recent.length > 0 && (
        <p data-room-find-recent className="mt-1 flex flex-wrap items-center gap-1 text-sandstone">
          <span>Recent:</span>
          {recent.map((q) => (
            <button key={q} type="button" disabled={busy} onClick={() => { setText(q); void search(q, work, chapter); }} className="max-w-full truncate rounded border border-sandstone/40 px-1.5 py-0.5 normal-case text-paper hover:bg-timber/40">{q}</button>
          ))}
          <button type="button" onClick={() => { writeRecent([]); setRecent([]); inputRef.current?.focus(); }} className="px-1 underline underline-offset-2">Clear<span className="sr-only"> recent searches</span></button>
        </p>
      )}
      <p ref={saidRef} tabIndex={-1} aria-live="polite" data-room-find-said className="mt-2 text-sandstone">{said}</p>
      {/* L34: how many times in each work with a hit, from the full count (not the lines below) */}
      {found && found.result.perWork && !found.result.work && found.result.perWork.length > 0 && (
        <p data-room-find-per-work className="mt-1 text-xs text-sandstone">
          <span className="sr-only">By work: </span>
          {found.result.perWork.map((w, i) => (
            <Fragment key={w.slug}>{i > 0 && <span aria-hidden="true"> · </span>}<span className="whitespace-nowrap">{w.title} <b className="text-paper">{w.found}</b></span></Fragment>
          ))}
        </p>
      )}
      {/* L43: how many times in each chapter of each work (or of the one work chosen), from the full count */}
      {byChapter.length > 0 && (
        <ul data-room-find-per-chapter aria-label="By chapter" className="mt-1 space-y-0.5 text-xs text-sandstone">
          {byChapter.map((w) => (
            <li key={w.slug}>
              {!found?.result.work && <span className="text-paper">{w.title}: </span>}
              {w.chapters.map((c, i) => (
                <Fragment key={c.position}>{i > 0 && ", "}
                  <button type="button" data-room-find-go={`${w.slug}:${c.position}`} onClick={() => lookIn(w.slug, c.position)} disabled={busy}
                    aria-label={`${c.chapter} · ${c.found}: find in ${w.title}, ${c.chapter} only`}
                    className="whitespace-nowrap underline underline-offset-2 hover:text-ember">{c.chapter} · <b className="text-paper">{c.found}</b></button>
                </Fragment>
              ))}
            </li>
          ))}
        </ul>
      )}
      {lines.length > 0 && (
        <button type="button" onClick={download} data-room-find-csv className="mt-1 rounded border border-lamplight/50 px-2 py-1 text-xs uppercase tracking-wider text-lamplight hover:bg-timber/40">Download these lines</button>
      )}
      {lines.length > 0 && (
        <ol data-room-find-lines className="mt-2 divide-y divide-timber-dark/60">
          {lines.map((l, i) => (
            <li key={i} className="py-2">
              <Link href={`/works/${l.slug}/proof?ch=${l.position}&para=${l.paragraph}`} onClick={() => handOver(i)} className="text-lamplight underline underline-offset-2 hover:text-ember">
                {l.title}<span className="text-sandstone"> · {l.chapter} · paragraph {l.paragraph + 1}</span>
              </Link>
              <p className="mt-1 font-serif text-base text-paper">{l.sentence.slice(0, l.at[0])}<mark className="bg-transparent font-semibold text-lamplight underline underline-offset-2">{l.sentence.slice(l.at[0], l.at[1])}</mark>{l.sentence.slice(l.at[1])}</p>
            </li>
          ))}
        </ol>
      )}
    </form>
  );
}
