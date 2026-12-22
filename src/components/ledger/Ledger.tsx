"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLibrary } from "@/components/LibraryProvider";
import { currentLoans } from "@/lib/store/actions";
import type { Highlight, Loan, ReadingSession, Bookmark } from "@/lib/store/types";
import { dayKey, formatHours, loanHistory, notesToMarkdown, secondsPerDay, secondsPerWork, streaks, type ExportContext } from "@/lib/ledger/ledger";
import { estimateWpm } from "@/lib/reading-time/speed";
import { percentRead } from "@/lib/reading-time/engine";
import { periodInfo, loanStatus } from "@/lib/checkout/loans";

export interface LedgerWork { slug: string; title: string; versions: { key: string; edition: string; chapters: { index: number; title: string; wordCount: number }[] }[] }

export function Ledger({ works }: { works: LedgerWork[] }) {
  const { store, member } = useLibrary();
  const [data, setData] = useState<null | { sessions: ReadingSession[]; loans: Loan[]; highlights: Highlight[]; bookmarks: Bookmark[] }>(null);
  useEffect(() => {
    Promise.all([store.listSessions(), currentLoans(store), store.listHighlights(), store.listBookmarks()])
      .then(([sessions, loans, highlights, bookmarks]) => setData({ sessions, loans, highlights, bookmarks }))
      .catch(() => setData({ sessions: [], loans: [], highlights: [], bookmarks: [] }));
  }, [store]);

  const now = useMemo(() => new Date(), []);
  const titles = useMemo(() => Object.fromEntries(works.map((w) => [w.slug, w.title])), [works]);
  const exportCtx: ExportContext = useMemo(
    () => ({
      readerName: member.name,
      now,
      manuscripts: Object.fromEntries(works.flatMap((w) => w.versions.map((v) => [v.key, { title: w.title, edition: v.edition, chapterTitles: Object.fromEntries(v.chapters.map((c) => [c.index, c.title])) }]))),
    }),
    [works, member.name, now],
  );

  if (!data) return <p className="font-display italic text-parchment-dim">Opening the ledger…</p>;
  const perWork = secondsPerWork(data.sessions);
  const perDay = secondsPerDay(data.sessions);
  const st = streaks(data.sessions, now);
  const total = Object.values(perWork).reduce((a, b) => a + b, 0);
  const speed = estimateWpm(data.sessions);
  const days = Array.from({ length: 28 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 27 + i));
  const maxDay = Math.max(60, ...days.map((d) => perDay[dayKey(d)] ?? 0));
  const readWorks = works.filter((w) => perWork[w.slug] || data.bookmarks.some((b) => b.workSlug === w.slug));

  const download = () => {
    const md = notesToMarkdown(data.highlights, exportCtx);
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sojourner-notes-${dayKey(new Date())}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-10">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="ledger-stats">
        {[
          ["Time reading", formatHours(total)],
          ["Current streak", `${st.current} day${st.current === 1 ? "" : "s"}`],
          ["Longest streak", `${st.longest} day${st.longest === 1 ? "" : "s"}`],
          ["Your pace", `${speed.wpm} wpm`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-sm bg-stone-850/80 p-3 ring-1 ring-timber-700/50">
            <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">{k}</dt>
            <dd className="font-display text-2xl text-parchment">{v}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="days">
        <h2 id="days" className="mb-2 font-display text-2xl text-lamp-soft">The last four weeks</h2>
        <ol className="flex h-24 items-end gap-[3px]" aria-label="Minutes read per day">
          {days.map((d) => {
            const sec = perDay[dayKey(d)] ?? 0;
            const label = `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: ${formatHours(sec)}`;
            return (
              <li key={dayKey(d)} className="flex-1" title={label} aria-label={label}>
                <div className="rounded-t-sm bg-ochre" style={{ height: `${Math.max(sec ? 6 : 2, (sec / maxDay) * 96)}px`, opacity: sec ? 1 : 0.25 }} />
              </li>
            );
          })}
        </ol>
        <p className="mt-1 flex justify-between font-mono text-[10px] text-muted"><span>4 weeks ago</span><span>today</span></p>
      </section>

      <section aria-labelledby="books">
        <h2 id="books" className="mb-3 font-display text-2xl text-lamp-soft">Hours by book</h2>
        {readWorks.length === 0 ? (
          <p className="font-display italic text-parchment-dim">Nothing read yet. <Link href="/" className="underline">Choose a book in the Front Hall.</Link></p>
        ) : (
          <table className="w-full text-left font-serif text-sm">
            <thead className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted">
              <tr><th className="py-1 font-normal">Book</th><th className="font-normal">Time</th><th className="font-normal">Read</th></tr>
            </thead>
            <tbody className="divide-y divide-timber-700/40">
              {readWorks.map((w) => {
                const bms = data.bookmarks.filter((b) => b.workSlug === w.slug);
                const pct = Math.max(0, ...bms.map((b) => percentRead(w.versions.find((v) => v.key === b.manuscriptKey)?.chapters ?? [], b)));
                return (
                  <tr key={w.slug}>
                    <td className="py-2"><Link href={`/works/${w.slug}`} className="text-parchment hover:text-lamp-soft">{w.title}</Link><span className="block font-display text-xs italic text-lamp-soft">Itumeleng Ntseng</span></td>
                    <td className="font-mono text-parchment-dim">{formatHours(perWork[w.slug] ?? 0)}</td>
                    <td className="font-mono text-parchment-dim">{pct}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="notes">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="notes" className="font-display text-2xl text-lamp-soft">Notes & highlights</h2>
          <button onClick={download} className="rounded-sm bg-lamp px-3 py-1.5 font-display font-semibold text-ink hover:bg-lamp-soft">Export notes (Markdown)</button>
        </div>
        {data.highlights.length === 0 ? (
          <p className="font-display italic text-parchment-dim">Select a passage while reading to keep it here.</p>
        ) : (
          <ul className="space-y-3">
            {[...data.highlights].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30).map((h) => (
              <li key={h.id} className="border-l-2 pl-3" style={{ borderColor: `var(--${h.color})` }}>
                <p className="font-mono text-[10px] uppercase tracking-widest text-muted">{titles[h.workSlug] ?? h.workSlug}</p>
                <p className="font-serif italic text-parchment-dim">“{h.text}”</p>
                {h.note && <p className="font-serif text-parchment">{h.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="history">
        <h2 id="history" className="mb-3 font-display text-2xl text-lamp-soft">Borrowing history</h2>
        {data.loans.length === 0 ? (
          <p className="font-display italic text-parchment-dim">No loans yet.</p>
        ) : (
          <ol className="divide-y divide-timber-700/40 font-mono text-xs text-parchment-dim">
            {loanHistory(data.loans).map((l) => {
              const s = loanStatus(l, now);
              return (
                <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-serif text-sm text-parchment">{titles[l.workSlug] ?? l.workSlug}</span>
                  <span>
                    {new Date(l.borrowedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {periodInfo(l.period).label.toLowerCase()}
                    {l.renewals ? ` · renewed ${l.renewals}×` : ""} · {s === "returned" ? "returned" : s === "expired" ? "overdue" : "on loan"}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
