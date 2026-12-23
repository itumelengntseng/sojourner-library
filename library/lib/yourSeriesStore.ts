// L14: the reader's own progress through each series, for the ledger (and L15's "what next in the series?").
import { loadCatalogue } from "./catalogueServer";
import { myFinishes } from "./ledgerStore";
import { latestLoan } from "./loanDesk";
import { loadDesk } from "./loanStore";
import { myPace } from "./sessionStore";
import { foldSeries } from "./seriesShelf";
import { workStats } from "./workStats";
import { yourSeries, type SeriesWorkProgress, type YourSeriesRow } from "./yourSeries";

/** Each work of a series (two or more works) with the reader's latest bookmark and finish, in catalogue order. */
export async function mySeriesProgress(wpm?: number): Promise<{ works: SeriesWorkProgress[]; wpm: number }> {
  const all = (await loadCatalogue()).works;
  const counts = new Map<string, number>();
  for (const w of all) { const k = foldSeries(w.series); if (k) counts.set(k, (counts.get(k) ?? 0) + 1); }
  const inSeries = all.filter((w) => (counts.get(foldSeries(w.series)) ?? 0) >= 2);
  const [pace, fins] = await Promise.all([wpm ? Promise.resolve({ wpm }) : myPace(), myFinishes(inSeries.map((w) => w.slug))]);
  const works = await Promise.all(inSeries.map(async (w) => {
    const d = await loadDesk(w.slug);
    return { slug: w.slug, title: w.title, series: w.series, words: workStats(w, pace.wpm).words,
      bookmarkOffset: latestLoan(d.loans, d.workId, d.readerId)?.bookmark.wordOffset ?? 0, finished: fins[w.slug] !== undefined };
  }));
  return { works, wpm: pace.wpm };
}

export async function myYourSeries(knownWpm?: number): Promise<YourSeriesRow[]> {
  const { works, wpm } = await mySeriesProgress(knownWpm);
  return yourSeries(works, wpm);
}
