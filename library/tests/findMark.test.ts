import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findQuery, findRanges, splitAtRanges, FIND_MARK_KEY, FIND_MARK_MS } from "@/lib/engine/find";

// L30: when "Find in this work" opens a paragraph, the found words in it are marked for a moment.
describe("marking the found words in the paragraph opened (L30)", () => {
  it("finds where the words stand, with L27's rules (capitals, accents, curly apostrophes, the start of a last word)", () => {
    const t = "The Road\u2019s end. Then the road, and roadside café.";
    expect(findRanges(t, findQuery("road")!)).toEqual([[4, 10], [25, 29], [35, 43]]);
    expect(findRanges(t, findQuery("the road")!)).toEqual([[0, 10], [21, 29]]);
    expect(findRanges(t, findQuery("cafe")!)).toEqual([[44, 48]]);
    expect(findRanges(t, findQuery("zebra")!)).toEqual([]);
  });
  it("splits a stretch of text at the ranges, keeping the absolute offsets the reading room selects by", () => {
    expect(splitAtRanges("a road and a road", 100, [[102, 106], [113, 117]])).toEqual([
      { text: "a ", start: 100, found: false }, { text: "road", start: 102, found: true },
      { text: " and a ", start: 106, found: false }, { text: "road", start: 113, found: true },
    ]);
    // a range that starts before this stretch, or none in it
    expect(splitAtRanges("ad end", 104, [[102, 106]])).toEqual([{ text: "ad", start: 104, found: true }, { text: " end", start: 106, found: false }]);
    expect(splitAtRanges("plain", 0, [[50, 60]])).toEqual([{ text: "plain", start: 0, found: false }]);
    for (const s of [splitAtRanges("a road and a road", 100, [[102, 106], [113, 117]])]) expect(s.map((x) => x.text).join("")).toBe("a road and a road");
  });
  it("marks for a moment only, by this tab's session store (never the address), and saves nothing", () => {
    expect(FIND_MARK_MS).toBeLessThanOrEqual(10_000);
    expect(FIND_MARK_KEY).toBe("soj:find-mark");
    const view = readFileSync("components/ReaderView.tsx", "utf8");
    expect(view).toContain("window.setTimeout(() => setFindMark(null), FIND_MARK_MS)");
    expect(view).toContain("window.sessionStorage.removeItem(FIND_MARK_KEY)");
    expect(view).toContain("<mark key={f.start} data-start={f.start} data-find-mark");
    const find = readFileSync("components/FindInWork.tsx", "utf8");
    expect(find).toContain("window.sessionStorage.setItem(FIND_MARK_KEY");
    expect(find).toContain("href={`${base}?ch=${h.position}&para=${h.paragraph}`}");
  });
});
