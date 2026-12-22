// L11: on the halls' shelves, a series' works stand together (the shelf order already sorts by
// series, then series order — catalogueRows) under one small label with the series' name.
import { foldSeries } from "./seriesShelf";

export interface SeriesGroup<T> { series: string | null; works: T[] }

/** Consecutive works of the same series as one group; works with no series stand alone. */
export function groupBySeries<T extends { series?: string | null }>(shelf: T[]): SeriesGroup<T>[] {
  const out: SeriesGroup<T>[] = [];
  for (const w of shelf) {
    const k = foldSeries(w.series);
    const last = out[out.length - 1];
    if (k && last && last.series !== null && foldSeries(last.series) === k) last.works.push(w);
    else out.push({ series: k ? (w.series as string).trim().replace(/\s+/g, " ") : null, works: [w] });
  }
  return out;
}

/** Label groups only when the shelf is in its own order and some series has a work in it. */
export function shelfGroups<T extends { series?: string | null }>(shelf: T[], sort: string): SeriesGroup<T>[] | null {
  if (sort !== "shelf") return null;
  const groups = groupBySeries(shelf);
  return groups.some((g) => g.series) ? groups : null;
}
