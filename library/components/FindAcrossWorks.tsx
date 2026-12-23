"use client";

// L28: the Writer's Room's "Find across your works": every place a word or phrase stands, with its sentence,
// each opening that chapter at the paragraph in the proof copy.
import Link from "next/link";
import { useState } from "react";
import { findAcrossWorksAction } from "@/app/writers-room/actions";
import { FIND_MAX_CHARS, roomFindSummary, type RoomFindLine } from "@/lib/engine/find";

export function FindAcrossWorks() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [lines, setLines] = useState<RoomFindLine[]>([]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setLines([]); setSaid("Looking…");
    const r = await findAcrossWorksAction(text).catch(() => ({ ok: false as const, error: "That search didn't work. Try again." }));
    setBusy(false);
    if (!r.ok) { setSaid(r.error); return; }
    setSaid(roomFindSummary(text, r.result)); setLines(r.result.lines);
  };
  return (
    <form role="search" aria-label="Find across your works" onSubmit={submit} className="font-sans text-sm">
      <label htmlFor="find-across" className="block text-xs uppercase tracking-wider text-sandstone">Word or phrase</label>
      <span className="mt-1 flex gap-2">
        <input id="find-across" type="search" value={text} maxLength={FIND_MAX_CHARS} autoComplete="off" onChange={(e) => setText(e.target.value)}
          className="min-w-0 flex-1 rounded border border-sandstone/40 bg-ink/40 px-2 py-1.5 text-paper" />
        <button type="submit" disabled={busy} className="rounded bg-lamplight px-3 py-1.5 font-semibold text-ink hover:bg-ember">Find</button>
      </span>
      <p aria-live="polite" data-room-find-said className="mt-2 text-sandstone">{said}</p>
      {lines.length > 0 && (
        <ol data-room-find-lines className="mt-2 divide-y divide-timber-dark/60">
          {lines.map((l, i) => (
            <li key={i} className="py-2">
              <Link href={`/works/${l.slug}/proof?ch=${l.position}&para=${l.paragraph}`} className="text-lamplight underline underline-offset-2 hover:text-ember">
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
