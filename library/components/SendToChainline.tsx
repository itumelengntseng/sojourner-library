"use client";
import { useEffect, useMemo, useState } from "react";
import { compareEditions, editionFromZip, editionRowLine, editionSummary, freeLine } from "@/lib/editionCompare";
import { BLURB_MAX, DEFAULT_COLOUR, SUBTITLE_MAX, cardInk, subtitleWarning } from "@/lib/chainlineCard";
import { glossaryNote } from "@/lib/glossary";
import { parseSent, parseSeriesColour, seriesKey, seriesOffer, sentKey, sentNote, type SentCard, type SeriesColour } from "@/lib/chainlineSent";

function read(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function write(key: string, v: string) {
  try { window.localStorage.setItem(key, v); } catch { /* private mode: the note just won't stick */ }
}

/** L1: beside "Download Markdown" — the edition plus its Chainline card in one zip. Owner-only, read-only.
 *  L7: previews the card as it will stand on Chainline's shelf, live as the form changes.
 *  L6: says whether the zip brings a glossary, and how many words.
 *  L5: remembers (per browser) when this work was last sent, and starts the form from that card.
 *  L9: offers the colour last sent for another work in the same series, one click away.
 *  L48: compares the work with the edition sent last time (a file read in this browser only). */
export function SendToChainline({ slug, title, description = "", chapters, glossaryWords, series = null }: { slug: string; title: string; description?: string; chapters: number; glossaryWords?: number; series?: string | null }) {
  const id = `cl-${slug.replace(/[^a-z0-9-]/g, "")}`;
  const max = Math.max(chapters, 1);
  const [colour, setColour] = useState(DEFAULT_COLOUR);
  const [subtitle, setSubtitle] = useState("");
  const [blurb, setBlurb] = useState(description.slice(0, BLURB_MAX));
  const [free, setFree] = useState(1);
  const [sent, setSent] = useState<SentCard | null | undefined>(undefined); // undefined = not read yet
  const [seriesLast, setSeriesLast] = useState<SeriesColour | null>(null);
  const sKey = seriesKey(series);
  useEffect(() => {
    const s = parseSent(read(sentKey(slug)), Date.now(), max);
    setSent(s);
    if (s) { setColour(s.colour); setSubtitle(s.subtitle); setBlurb(s.blurb); setFree(s.free); }
    setSeriesLast(sKey ? parseSeriesColour(read(sKey), Date.now()) : null);
  }, [slug, max, sKey]);
  const offer = seriesOffer(seriesLast, slug, colour);
  // another work in the series may have been sent since this page loaded: look again whenever the form opens
  const reread = (open: boolean) => { if (open && sKey) setSeriesLast(parseSeriesColour(read(sKey), Date.now())); };
  const remember = () => {
    const s: SentCard = { at: Date.now(), colour, subtitle: subtitle.slice(0, SUBTITLE_MAX), blurb: blurb.slice(0, BLURB_MAX), free: Math.min(Math.max(free || 1, 1), max) };
    write(sentKey(slug), JSON.stringify(s));
    setSent(s);
    if (sKey && /^#[0-9a-f]{6}$/i.test(colour)) write(sKey, JSON.stringify({ at: s.at, slug, title, colour: colour.toLowerCase() } satisfies SeriesColour));
  };
  // L48: the earlier edition is read here, in the browser; only the work as it stands now is fetched (owner-only)
  const [cmp, setCmp] = useState<{ earlier: string; now: string } | null>(null);
  const [cmpNote, setCmpNote] = useState("");
  const comparison = useMemo(() => (cmp ? compareEditions(cmp.earlier, cmp.now, Math.min(Math.max(free || 1, 1), max)) : null), [cmp, free, max]);
  const pickEarlier = async (file: File | undefined) => {
    setCmp(null);
    if (!file) { setCmpNote(""); return; }
    if (file.size > 50_000_000) { setCmpNote("That file is too large to be an edition."); return; }
    setCmpNote("Comparing…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
      const earlier = zip ? editionFromZip(bytes) : new TextDecoder().decode(bytes);
      if (earlier === null) { setCmpNote("That zip holds no edition this can read. Pick the .md inside it instead."); return; }
      if (!/^## /m.test(earlier) && !/^# /m.test(earlier)) { setCmpNote("That file has no chapter headings, so it isn't an edition."); return; }
      const res = await fetch(`/writers-room/export/${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (!res.ok) { setCmpNote("The work as it stands now couldn't be read. Try again."); return; }
      setCmp({ earlier, now: await res.text() });
      setCmpNote("");
    } catch {
      setCmpNote("That file couldn't be read.");
    }
  };
  const field = "mt-1 w-full rounded-sm border border-timber bg-stone-wall/70 px-2 py-1.5 font-sans text-sm text-paper";
  const label = "mt-2 block font-sans text-[0.65rem] uppercase tracking-wider text-sandstone";
  return (
    <details className="inline-block align-top font-sans text-xs" data-series={series ?? ""} onToggle={(e) => reread(e.currentTarget.open)}>
      <summary className="cursor-pointer text-lamplight underline underline-offset-2">Send to Chainline<span className="sr-only">: {title}</span></summary>
      <form method="get" action={`/writers-room/chainline/${encodeURIComponent(slug)}`} onSubmit={remember} className="mt-2 max-w-sm rounded-sm border border-timber-dark bg-ink/40 p-3">
        <p className="text-sandstone">One zip with this work&apos;s edition and its Chainline card. On Chainline&apos;s side: <code>python lab/import_books.py edition &lt;the zip&gt; books</code>, then <code>python lab/prepare.py</code>.</p>
        <p role="status" className="mt-1 min-h-4 text-sandstone">{sent !== undefined && sentNote(sent)}</p>
        <p className="mt-1 text-sandstone" data-glossary-note>{glossaryNote(glossaryWords)}</p>
        <label htmlFor={`${id}-colour`} className={label}>Colour on Chainline&apos;s shelf</label>
        <span className="flex flex-wrap items-center gap-2">
          <input id={`${id}-colour`} name="colour" type="color" value={colour} onChange={(e) => setColour(e.target.value)} className="mt-1 h-9 w-16 rounded-sm border border-timber bg-stone-wall/70" />
          {offer && (
            <button type="button" data-series-colour onClick={() => setColour(offer.colour)} className="mt-1 inline-flex items-center gap-1.5 rounded-sm border border-timber px-2 py-1 text-lamplight hover:bg-lamplight/10">
              <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm border border-paper/40" style={{ background: offer.colour }} />
              Same colour as last time for this series<span className="text-sandstone"> · {offer.title}</span><span className="sr-only"> ({offer.colour})</span>
            </button>
          )}
        </span>
        <label htmlFor={`${id}-subtitle`} className={label}>Subtitle</label>
        <input id={`${id}-subtitle`} name="subtitle" maxLength={SUBTITLE_MAX} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className={field} />
        <label htmlFor={`${id}-blurb`} className={label}>Blurb</label>
        <textarea id={`${id}-blurb`} name="blurb" maxLength={BLURB_MAX} rows={3} value={blurb} onChange={(e) => setBlurb(e.target.value)} className={field} />
        <label htmlFor={`${id}-free`} className={label}>Free chapters</label>
        <input id={`${id}-free`} name="free" type="number" min={1} max={max} value={free} onChange={(e) => setFree(Number(e.target.value))} className={`${field} w-20`} />
        <figure className="mt-3" data-card-preview>
          <figcaption className={label}>On Chainline&apos;s shelf</figcaption>
          <div aria-hidden="true" className="mt-1 flex aspect-[4/5] w-32 flex-col justify-end p-3" style={{ background: /^#[0-9a-f]{6}$/i.test(colour) ? colour : DEFAULT_COLOUR, color: cardInk(colour), fontFamily: "Archivo, Arial, sans-serif" }}>
            <span className="text-base font-extrabold leading-tight break-words">{title}</span>
            {subtitle.trim() && <span className="mt-1 text-[0.65rem] font-semibold tracking-wide break-words">{subtitle.slice(0, SUBTITLE_MAX)}</span>}
          </div>
          <p role="status" className="mt-1 text-ember empty:hidden" data-contrast-warning>{subtitleWarning(colour, subtitle) ?? ""}</p>
          <p className="mt-1 text-sandstone"><span className="font-semibold text-paper">{title}</span>{subtitle.trim() ? ` · ${subtitle.slice(0, SUBTITLE_MAX)}` : ""} · Itumeleng Ntseng · {free > 1 ? `the first ${Math.min(free, max)} chapters free` : "chapter one free"}</p>
        </figure>
        <div className="mt-3" data-edition-compare>
          <label htmlFor={`${id}-earlier`} className={label}>Compare with the edition you sent last time</label>
          <p className="mt-1 text-sandstone">Pick that file (the .md, or the zip for Chainline). It is read in this browser only; nothing is uploaded.</p>
          <input id={`${id}-earlier`} type="file" accept=".md,.zip,text/markdown,application/zip" onChange={(e) => pickEarlier(e.target.files?.[0])}
            className="mt-1 block w-full text-sandstone file:mr-2 file:rounded-sm file:border file:border-timber file:bg-stone-wall/70 file:px-2 file:py-1 file:text-paper" />
          <div aria-live="polite" className="mt-1 text-sandstone" data-compare-result>
            {cmpNote && <p>{cmpNote}</p>}
            {comparison && (
              <>
                <p className="text-paper">{editionSummary(comparison)}</p>
                <p>{freeLine(comparison, Math.min(Math.max(free || 1, 1), max))}</p>
                {comparison.rows.some((r) => r.kinds.join() !== "same") && (
                  <ul className="mt-1 list-disc pl-4">
                    {comparison.rows.filter((r) => r.kinds.join() !== "same").map((r) => (
                      <li key={`${r.kinds[0]}-${r.position}-${r.title}`} data-kind={r.kinds.join(" ") || "renumbered"}>{editionRowLine(r)}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
        <button type="submit" className="mt-3 rounded-sm border border-lamplight/60 px-3 py-1.5 text-lamplight hover:bg-lamplight/10">Download for Chainline</button>
      </form>
    </details>
  );
}
