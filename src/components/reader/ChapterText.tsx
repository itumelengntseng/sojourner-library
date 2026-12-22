"use client";
import { memo } from "react";
import type { Chapter } from "@/lib/manuscripts/types";
import type { Highlight } from "@/lib/store/types";
import { segments } from "./inline";

const COLOR: Record<Highlight["color"], string> = {
  ochre: "var(--hl-ochre)",
  clay: "var(--hl-clay)",
  sky: "var(--hl-sky)",
};

function hlFor(word: number, hls: Highlight[]): Highlight | undefined {
  return hls.find((h) => word >= h.startWord && word <= h.endWord);
}

/** Renders one chapter; every word is a span with `data-w` (chapter-relative index). */
export const ChapterText = memo(function ChapterText({ chapter, highlights }: { chapter: Chapter; highlights: Highlight[] }) {
  return (
    <div className="reader-text">
      <h2 className="reader-chapter-title">{chapter.title}</h2>
      {chapter.blocks.map((b, i) => {
        if (b.kind === "break") return <p key={i} className="reader-break" aria-hidden="true">⁂</p>;
        const segs = segments(b.text, b.wordStart);
        const Tag = b.kind === "quote" ? "blockquote" : "p";
        return (
          <Tag key={i} data-ws={b.wordStart}>
            {segs.map((s, j) => {
              const h = s.word !== undefined ? hlFor(s.word, highlights) : undefined;
              // a space between two highlighted words of the same highlight stays highlighted
              const prevW = segs[j - 1]?.word;
              const nextW = segs[j + 1]?.word;
              const hs = s.word === undefined && prevW !== undefined && nextW !== undefined ? hlFor(prevW, highlights) : undefined;
              const hlx = h ?? (hs && hs === hlFor(nextW!, highlights) ? hs : undefined);
              const cls = [s.em && "italic", s.strong && "font-semibold"].filter(Boolean).join(" ") || undefined;
              const style = hlx ? { background: COLOR[hlx.color] } : undefined;
              return s.word !== undefined ? (
                <span key={j} data-w={s.word} className={cls} style={style} data-hl={h?.id}>{s.text}</span>
              ) : (
                <span key={j} className={cls} style={style}>{s.text}</span>
              );
            })}
          </Tag>
        );
      })}
    </div>
  );
});
