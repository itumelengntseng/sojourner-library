// L14: "Your series" on the ledger — for each series the reader has begun, how far along it they are.
// L15 reads `nextInSeries` for the reading-time box's "what should I read next in the series?".
// Works come in catalogue order (series, then series_order, then title — catalogueRows), so the
// first unfinished work of a series is the next one to read.
import { minutesFor } from "./engine/readingTime";
import { seriesFacts } from "./librarian";
import { foldSeries } from "./seriesShelf";

export interface SeriesWorkProgress { slug: string; title: string; series?: string | null; words: number; bookmarkOffset: number; finished: boolean }

export interface NextInSeries { slug: string; title: string; minutesLeft: number; started: boolean }

export interface YourSeriesRow {
  series: string;
  /** L17: the series' works, in series order (for "Notes for this series"). */
  slugs: string[];
  works: number;
  finished: number;
  totalWords: number;
  wordsRead: number;
  /** Whole percent of the series' words read, rounded down (100 only when every word is read). */
  percent: number;
  minutesLeft: number;
  next: NextInSeries | null;
}

const readOf = (w: SeriesWorkProgress) => (w.finished ? Math.max(0, w.words) : Math.min(Math.max(0, w.bookmarkOffset), Math.max(0, w.words)));

/** The first work of a series (in series order) the reader hasn't finished, with the time left in it; null when all are finished. */
export function nextInSeries(run: SeriesWorkProgress[], wpm: number): NextInSeries | null {
  const w = run.find((x) => !x.finished);
  if (!w) return null;
  const read = readOf(w);
  return { slug: w.slug, title: w.title, minutesLeft: minutesFor(Math.max(0, w.words) - read, wpm), started: read > 0 };
}

/** Every series of two or more works that the reader has begun (a bookmark or a finish in any of its works). */
export function yourSeries(works: SeriesWorkProgress[], wpm: number): YourSeriesRow[] {
  const groups = new Map<string, SeriesWorkProgress[]>();
  for (const w of works) {
    const k = foldSeries(w.series);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), w]);
  }
  const rows: YourSeriesRow[] = [];
  for (const run of groups.values()) {
    if (run.length < 2 || !run.some((w) => w.finished || w.bookmarkOffset > 0)) continue;
    const name = (run[0].series as string).trim().replace(/\s+/g, " ");
    const f = seriesFacts(name, run);
    const left = Math.max(0, f.totalWords - f.wordsRead);
    rows.push({
      series: name, slugs: run.map((w) => w.slug), works: run.length, finished: run.filter((w) => w.finished).length,
      totalWords: f.totalWords, wordsRead: f.wordsRead,
      percent: f.totalWords > 0 ? (left === 0 ? 100 : Math.min(99, Math.floor((100 * f.wordsRead) / f.totalWords))) : 0,
      minutesLeft: minutesFor(left, wpm),
      next: nextInSeries(run, wpm),
    });
  }
  return rows;
}

/** L16: for the front hall — the first series (catalogue order) with a work finished whose next work isn't begun. */
export function nextUnbegun(rows: YourSeriesRow[]): { series: string; next: NextInSeries } | null {
  const r = rows.find((x) => x.finished > 0 && x.next && !x.next.started);
  return r && r.next ? { series: r.series, next: r.next } : null;
}

/** L18: the reader's progress in a series, for the work page's series box: "You've read 1 of 2 · 64% of its words". */
export function seriesProgressLine(row: Pick<YourSeriesRow, "works" | "finished" | "percent">): string {
  return `You've read ${row.finished} of ${row.works} · ${row.percent}% of its words`;
}
