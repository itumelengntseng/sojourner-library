// L12: a work's neighbours in its series. The catalogue is already in series order
// (series, then series_order, then title — catalogueRows), so the neighbours are the
// works of the same series just before and after it on that list.
import { foldSeries } from "./seriesShelf";

export interface SeriesNeighbours<T> { series: string; before: T | null; next: T | null; place: number; of: number }

export function seriesNeighbours<T extends { slug: string; series?: string | null }>(works: T[], slug: string): SeriesNeighbours<T> | null {
  const me = works.find((w) => w.slug === slug);
  const k = foldSeries(me?.series);
  if (!me || !k) return null;
  const run = works.filter((w) => foldSeries(w.series) === k);
  const i = run.findIndex((w) => w.slug === slug);
  if (run.length < 2) return null;
  return { series: (me.series as string).trim().replace(/\s+/g, " "), before: run[i - 1] ?? null, next: run[i + 1] ?? null, place: i + 1, of: run.length };
}

/** L13: every work in the work's series, in series order (empty when it is in none). */
export function seriesRun<T extends { slug: string; series?: string | null }>(works: T[], slug: string): T[] {
  const k = foldSeries(works.find((w) => w.slug === slug)?.series);
  return k ? works.filter((w) => foldSeries(w.series) === k) : [];
}
