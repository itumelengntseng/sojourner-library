"use client";
import { chapterRemainingWords, formatMinutes, minutesFor, minutesPerDayFor, percentRead, remainingWords, type ChapterStat, type Position } from "@/lib/reading-time/engine";
import type { SpeedEstimate } from "@/lib/reading-time/speed";

export function TimeWidgets({ chapters, position, speed, showChapter = true }: { chapters: ChapterStat[]; position: Position | null; speed: SpeedEstimate; showChapter?: boolean }) {
  const left = remainingWords(chapters, position);
  const chLeft = position ? chapterRemainingWords(chapters, position) : chapters[0]?.wordCount ?? 0;
  const cards = [
    { k: "To finish", v: formatMinutes(minutesFor(left, speed.wpm)), sub: `${left.toLocaleString("en")} words left` },
    ...(showChapter ? [{ k: "This chapter", v: formatMinutes(minutesFor(chLeft, speed.wpm)), sub: `${chLeft.toLocaleString("en")} words` }] : []),
    { k: "In a week", v: `${formatMinutes(minutesPerDayFor(left, speed.wpm, 7))}/day`, sub: "to finish in 7 days" },
    {
      k: "Your pace",
      v: `${speed.wpm} wpm`,
      sub: speed.basis === "default" ? "starting pace — learns as you read" : speed.basis === "learning" ? `learning · ${speed.sessionsUsed} sitting${speed.sessionsUsed === 1 ? "" : "s"}` : `from your last ${speed.sessionsUsed} sittings`,
    },
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]" data-testid="time-widgets">
        {cards.map((c) => (
          <div key={c.k} className="rounded-sm bg-stone-950/60 px-3 py-2 ring-1 ring-timber-700/50">
            <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">{c.k}</dt>
            <dd className="font-display text-xl text-parchment">{c.v}</dd>
            <dd className="font-mono text-[11px] text-parchment-dim">{c.sub}</dd>
          </div>
        ))}
      </dl>
      {position && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-950" role="progressbar" aria-label="Read so far" aria-valuenow={percentRead(chapters, position)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-lamp" style={{ width: `${percentRead(chapters, position)}%` }} />
        </div>
      )}
    </div>
  );
}
