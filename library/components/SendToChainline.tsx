import { BLURB_MAX, DEFAULT_COLOUR, SUBTITLE_MAX } from "@/lib/chainlineCard";

/** L1: beside "Download Markdown" — the edition plus its Chainline card in one zip. Owner-only, read-only. */
export function SendToChainline({ slug, title, description = "", chapters }: { slug: string; title: string; description?: string; chapters: number }) {
  const id = `cl-${slug.replace(/[^a-z0-9-]/g, "")}`;
  const field = "mt-1 w-full rounded-sm border border-timber bg-stone-wall/70 px-2 py-1.5 font-sans text-sm text-paper";
  const label = "mt-2 block font-sans text-[0.65rem] uppercase tracking-wider text-sandstone";
  return (
    <details className="inline-block align-top font-sans text-xs">
      <summary className="cursor-pointer text-lamplight underline underline-offset-2">Send to Chainline<span className="sr-only">: {title}</span></summary>
      <form method="get" action={`/writers-room/chainline/${encodeURIComponent(slug)}`} className="mt-2 max-w-sm rounded-sm border border-timber-dark bg-ink/40 p-3">
        <p className="text-sandstone">One zip with this work&apos;s edition and its Chainline card. On Chainline&apos;s side: <code>python lab/import_books.py edition &lt;the zip&gt; books</code>, then <code>python lab/prepare.py</code>.</p>
        <label htmlFor={`${id}-colour`} className={label}>Colour on Chainline&apos;s shelf</label>
        <input id={`${id}-colour`} name="colour" type="color" defaultValue={DEFAULT_COLOUR} className="mt-1 h-9 w-16 rounded-sm border border-timber bg-stone-wall/70" />
        <label htmlFor={`${id}-subtitle`} className={label}>Subtitle</label>
        <input id={`${id}-subtitle`} name="subtitle" maxLength={SUBTITLE_MAX} className={field} />
        <label htmlFor={`${id}-blurb`} className={label}>Blurb</label>
        <textarea id={`${id}-blurb`} name="blurb" maxLength={BLURB_MAX} rows={3} defaultValue={description.slice(0, BLURB_MAX)} className={field} />
        <label htmlFor={`${id}-free`} className={label}>Free chapters</label>
        <input id={`${id}-free`} name="free" type="number" min={1} max={Math.max(chapters, 1)} defaultValue={1} className={`${field} w-20`} />
        <button type="submit" className="mt-3 rounded-sm border border-lamplight/60 px-3 py-1.5 text-lamplight hover:bg-lamplight/10">Download for Chainline</button>
      </form>
    </details>
  );
}
