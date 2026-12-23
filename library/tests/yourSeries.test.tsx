import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { nextInSeries, yourSeries, type SeriesWorkProgress } from "@/lib/yourSeries";
import { YourSeries } from "@/components/YourSeries";

const w = (slug: string, series: string | null, words: number, bookmarkOffset = 0, finished = false): SeriesWorkProgress =>
  ({ slug, title: `Title ${slug}`, series, words, bookmarkOffset, finished });

describe("Your series on the ledger (L14)", () => {
  it("sums works finished, words read and time left for a series begun, and names the first unfinished work", () => {
    const rows = yourSeries([w("a", "Placeholder Series", 1000, 0, true), w("b", "placeholder  series", 2000, 500), w("c", "Placeholder Series", 1000)], 250);
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect([r.series, r.works, r.finished, r.totalWords, r.wordsRead, r.percent, r.minutesLeft]).toEqual(["Placeholder Series", 3, 1, 4000, 1500, 37, 10]);
    expect(r.next).toEqual({ slug: "b", title: "Title b", minutesLeft: 6, started: true });
  });
  it("a finished work counts whole whatever its bookmark; a bookmark never counts past the work's end", () => {
    const r = yourSeries([w("a", "S", 1000, 10, true), w("b", "S", 1000, 5000)], 200)[0];
    expect([r.wordsRead, r.percent, r.minutesLeft]).toEqual([2000, 100, 0]);
    expect(r.next).toEqual({ slug: "b", title: "Title b", minutesLeft: 0, started: true });
  });
  it("leaves out series not begun, works in no series, and a series of one work", () => {
    expect(yourSeries([w("a", "S", 1000), w("b", "S", 1000), w("c", null, 1000, 500), w("d", "Alone", 1000, 500, true)], 250)).toEqual([]);
  });
  it("keeps the catalogue's order of series and rounds the share down until every word is read", () => {
    const rows = yourSeries([w("a", "First", 999, 998), w("b", "First", 1), w("c", "Second", 100, 0, true), w("d", "Second", 100, 0, true)], 250);
    expect(rows.map((r) => [r.series, r.percent, r.next?.slug ?? null])).toEqual([["First", 99, "a"], ["Second", 100, null]]);
  });
  it("the next work is the first unfinished one in series order, unstarted works say so", () => {
    expect(nextInSeries([w("a", "S", 1000, 0, true), w("b", "S", 500), w("c", "S", 500, 100)], 250)).toEqual({ slug: "b", title: "Title b", minutesLeft: 2, started: false });
    expect(nextInSeries([w("a", "S", 1000, 0, true)], 250)).toBeNull();
  });
  it("the ledger lists each series with its sums and links the next work; a whole series read says so; nothing when none is begun", () => {
    const html = renderToStaticMarkup(<YourSeries rows={yourSeries([w("a", "Placeholder Series", 1000, 0, true), w("b", "Placeholder Series", 2000)], 250)} />);
    expect(html).toContain("Your series");
    expect(html).toContain("1 of 2 works finished · 33% of its words read · about 8 min left at your pace");
    expect(html).toMatch(/Next in the series: <a [^>]*href="\/works\/b">Title b<\/a><span class="text-sandstone"> · about 8 min<\/span>/);
    const done = renderToStaticMarkup(<YourSeries rows={yourSeries([w("a", "S", 10, 0, true), w("b", "S", 10, 0, true)], 250)} />);
    expect(done).toContain("2 of 2 works finished · 100% of its words read · you have read the whole series");
    expect(done).not.toContain("/works/");
    expect(renderToStaticMarkup(<YourSeries rows={[]} />)).toBe("");
  });
});
