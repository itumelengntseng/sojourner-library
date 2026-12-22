"use client";
import { useState } from "react";
import type { ManuscriptSummary } from "@/lib/manuscripts/types";
import { canonLabel } from "@/lib/manuscripts/catalog";
import { formatMinutes, minutesFor } from "@/lib/reading-time/engine";
import { useReadingProfile } from "@/lib/hooks/useReadingProfile";
import { TimeWidgets } from "@/components/reading-time/TimeWidgets";
import { AskLibrarian } from "@/components/reading-time/AskLibrarian";
import { CheckoutPanel } from "@/components/checkout/CheckoutPanel";

export function WorkDesk({ workSlug, title, versions, initialCanon }: { workSlug: string; title: string; versions: ManuscriptSummary[]; initialCanon?: string }) {
  const [key, setKey] = useState(() => versions.find((v) => v.meta.canon_version === initialCanon)?.key ?? versions[0].key);
  const v = versions.find((x) => x.key === key) ?? versions[0];
  const profile = useReadingProfile();
  const bookmark = profile.bookmarks.find((b) => b.manuscriptKey === v.key);
  const position = bookmark ? { chapterIndex: bookmark.chapterIndex, wordOffset: bookmark.wordOffset } : null;
  const readHref = `/read/${workSlug}${v.meta.canon_version ? `?canon=${v.meta.canon_version}` : ""}`;

  return (
    <div className="space-y-6">
      {versions.length > 1 && (
        <div role="radiogroup" aria-label="Canon" className="inline-flex rounded-sm bg-stone-950/70 p-1 ring-1 ring-timber-700">
          {versions.map((x) => (
            <button
              key={x.key}
              role="radio"
              aria-checked={x.key === key}
              onClick={() => setKey(x.key)}
              className={`rounded-sm px-3 py-1.5 font-display text-base ${x.key === key ? "bg-timber-500 text-parchment" : "text-parchment-dim hover:text-lamp-soft"}`}
            >
              {canonLabel(x.meta.canon_version)}
            </button>
          ))}
        </div>
      )}

      <dl className="grid grid-cols-3 gap-3 font-mono text-sm" data-testid="work-stats">
        <div><dt className="text-[10px] uppercase tracking-[0.18em] text-muted">Words</dt><dd className="font-display text-2xl text-parchment" data-testid="word-count">{v.wordCount.toLocaleString("en")}</dd></div>
        <div><dt className="text-[10px] uppercase tracking-[0.18em] text-muted">Chapters</dt><dd className="font-display text-2xl text-parchment">{v.chapters.length}</dd></div>
        <div><dt className="text-[10px] uppercase tracking-[0.18em] text-muted">Reading time</dt><dd className="font-display text-2xl text-parchment">{formatMinutes(minutesFor(v.wordCount, profile.speed.wpm))}</dd></div>
      </dl>

      <CheckoutPanel workSlug={workSlug} title={title} readHref={readHref} />

      <TimeWidgets chapters={v.chapters} position={position} speed={profile.speed} showChapter={Boolean(position)} />
      <AskLibrarian chapters={v.chapters} position={position} wpm={profile.speed.wpm} typicalMinutesPerDay={profile.typicalMinutesPerDay} title={title} />

      <details className="rounded-sm bg-stone-850/60 p-4 ring-1 ring-timber-700/40">
        <summary className="cursor-pointer font-display text-lg text-parchment">Chapters</summary>
        <ol className="mt-3 divide-y divide-timber-700/40">
          {v.chapters.map((c) => (
            <li key={c.index} className="flex justify-between gap-3 py-1.5 font-serif text-sm">
              <span className="text-parchment">{c.title}</span>
              <span className="shrink-0 font-mono text-xs text-parchment-dim">{c.wordCount.toLocaleString("en")} words · {formatMinutes(minutesFor(c.wordCount, profile.speed.wpm))}</span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
