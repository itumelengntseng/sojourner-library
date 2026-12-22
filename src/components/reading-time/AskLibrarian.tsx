"use client";
import { useId, useState } from "react";
import { ask } from "@/lib/reading-time/query";
import type { ChapterStat, Position } from "@/lib/reading-time/engine";

const SUGGESTIONS = ["How long to finish?", "Can I finish by Friday?", "Minutes a day to finish in 5 days", "Time left in this chapter"];

/** Natural-language reading-time questions, answered locally by the engine. */
export function AskLibrarian(props: { chapters: ChapterStat[]; position: Position | null; wpm: number; typicalMinutesPerDay: number; title: string; compact?: boolean }) {
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const id = useId();
  const run = (text: string) => {
    setQ(text);
    setAnswer(ask(text, { ...props, now: new Date() }).answer);
  };
  return (
    <div className="rounded-sm bg-stone-850/80 p-4 ring-1 ring-timber-700/60">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) run(q);
        }}
      >
        <label htmlFor={id} className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">Ask the librarian</label>
        <div className="mt-1 flex gap-2">
          <input
            id={id}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Can I finish by Sunday?"
            className="min-w-0 flex-1 rounded-sm border border-timber-700 bg-stone-950/70 px-3 py-2 font-serif text-parchment placeholder:text-muted focus:border-lamp focus:outline-none"
          />
          <button className="rounded-sm bg-lamp px-3 py-2 font-display font-semibold text-ink hover:bg-lamp-soft">Ask</button>
        </div>
      </form>
      {!props.compact && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Example questions">
          {SUGGESTIONS.map((s) => (
            <li key={s}>
              <button type="button" onClick={() => run(s)} className="rounded-full border border-timber-700 px-2.5 py-0.5 font-serif text-xs text-parchment-dim hover:border-lamp hover:text-lamp-soft">{s}</button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" aria-live="polite" data-testid="librarian-answer" className="mt-3 min-h-6 font-display text-lg italic text-lamp-soft">{answer}</p>
    </div>
  );
}
