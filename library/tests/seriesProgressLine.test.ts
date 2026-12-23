import { describe, expect, it } from "vitest";
import { seriesProgressLine, yourSeries, type SeriesWorkProgress } from "@/lib/yourSeries";

const w = (slug: string, words: number, bookmarkOffset: number, finished: boolean): SeriesWorkProgress => ({ slug, title: slug, series: "Placeholder Series", words, bookmarkOffset, finished });

describe("the reader's progress in the work page's series box (L18)", () => {
  it("says works finished of the series and the share of its words read", () => {
    const row = yourSeries([w("a", 1000, 0, true), w("b", 1000, 280, false)], 230)[0];
    expect(seriesProgressLine(row)).toBe("You've read 1 of 2 · 64% of its words");
  });
  it("nothing for a series not begun", () => {
    expect(yourSeries([w("a", 1000, 0, false), w("b", 1000, 0, false)], 230)).toEqual([]);
  });
  it("says 100% only when every work is read", () => {
    expect(seriesProgressLine(yourSeries([w("a", 1000, 0, true), w("b", 1000, 0, true)], 230)[0])).toBe("You've read 2 of 2 · 100% of its words");
    expect(seriesProgressLine(yourSeries([w("a", 1000, 0, true), w("b", 1000, 999, false)], 230)[0])).toBe("You've read 1 of 2 · 99% of its words");
  });
});
