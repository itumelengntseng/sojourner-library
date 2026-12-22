"use client";
import type { Highlight } from "@/lib/store/types";
import type { ChapterStat } from "@/lib/reading-time/engine";

export function NotesPanel({ highlights, chapters, onJump }: { highlights: Highlight[]; chapters: ChapterStat[]; onJump: (h: Highlight) => void }) {
  if (highlights.length === 0) return <p className="font-display italic text-parchment-dim">Select a passage to highlight it or write in the margin.</p>;
  const sorted = [...highlights].sort((a, b) => a.chapterIndex - b.chapterIndex || a.startWord - b.startWord);
  return (
    <ol className="space-y-3">
      {sorted.map((h) => (
        <li key={h.id}>
          <button onClick={() => onJump(h)} className="w-full text-left">
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted">{chapters.find((c) => c.index === h.chapterIndex)?.title}</p>
            <p className="border-l-2 pl-2 font-serif text-sm italic text-parchment-dim" style={{ borderColor: `var(--${h.color})` }}>“{h.text}”</p>
            {h.note && <p className="mt-1 pl-2.5 font-serif text-sm text-parchment">{h.note}</p>}
          </button>
        </li>
      ))}
    </ol>
  );
}
