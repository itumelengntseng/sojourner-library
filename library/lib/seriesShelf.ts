// L10: the Writer's Room shows each work's series and can show one series at a time (?series=).
// Series names are compared with case and spacing folded, as Send to Chainline's memory does (L9).

export const SERIES_MAX = 120;

export function foldSeries(s: string | null | undefined): string {
  return (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** The ?series= value, tidied: one line, at most SERIES_MAX characters; "" when absent. */
export function cleanSeries(v: string | string[] | undefined): string {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, SERIES_MAX) : "";
}

/** Every series on the shelf once, with how many works carry it, in title order; the name as first written. */
export function seriesList<T extends { series?: string | null }>(works: T[]): { name: string; count: number }[] {
  const seen = new Map<string, { name: string; count: number }>();
  for (const w of works) {
    const k = foldSeries(w.series);
    if (!k) continue;
    const e = seen.get(k);
    if (e) e.count++;
    else seen.set(k, { name: (w.series as string).trim().replace(/\s+/g, " "), count: 1 });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** Works in the chosen series (all of them when none is chosen). */
export function filterBySeries<T extends { series?: string | null }>(works: T[], series: string): T[] {
  const k = foldSeries(series);
  return k ? works.filter((w) => foldSeries(w.series) === k) : works;
}

/** The link that shows one series (or every work), keeping a title search. */
export function seriesHref(series: string, find = ""): string {
  const q = new URLSearchParams();
  if (find) q.set("find", find);
  if (series) q.set("series", series);
  const s = q.toString();
  return `/writers-room${s ? `?${s}` : ""}#shelves`;
}
