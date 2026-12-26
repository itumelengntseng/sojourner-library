import { describe, expect, it } from "vitest";
import { contrast, groupLines, lineAt, nearestLine, parseRgb, rulerBand, stepLine, type Rgb } from "@/lib/readingRuler";

const DARK: Rgb = [29, 26, 23], PAPER_INK: Rgb = [244, 234, 215];
const SEPIA: Rgb = [239, 224, 194], SEPIA_INK: Rgb = [59, 42, 26];
const LIGHT: Rgb = [251, 248, 242], LIGHT_INK: Rgb = [29, 26, 23];
const LAMP: Rgb = [242, 197, 124];

describe("L62 reading ruler: the band", () => {
  it("reads colours", () => {
    expect(parseRgb("rgb(1, 2, 3)")).toEqual([1, 2, 3]);
    expect(parseRgb("rgba(4, 5, 6, 0.5)")).toEqual([4, 5, 6]);
    expect(parseRgb("#f2c57c")).toEqual(LAMP);
    expect(parseRgb("nope")).toBeNull();
  });
  it("keeps the text at 4.5:1 and shows on dark, sepia and light", () => {
    for (const [page, ink] of [[DARK, PAPER_INK], [SEPIA, SEPIA_INK], [LIGHT, LIGHT_INK]] as [Rgb, Rgb][]) {
      const band = rulerBand(page, ink, [LAMP, ink]);
      expect(band).not.toBeNull();
      expect(contrast(band!, ink)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(band!, page)).toBeGreaterThanOrEqual(1.12);
    }
  });
  it("falls back to the text's colour when the hue is lost on the page", () => {
    const band = rulerBand(DARK, PAPER_INK, [DARK, PAPER_INK]);
    expect(band).not.toBeNull();
    expect(band![0]).toBeGreaterThan(DARK[0]);
  });
  it("is the faintest band that shows", () => {
    const band = rulerBand(LIGHT, LIGHT_INK, [LIGHT_INK])!;
    expect(contrast(band, LIGHT)).toBeLessThan(1.3);
  });
});

describe("L62 reading ruler: lines", () => {
  const rects = [
    { top: 0, bottom: 30, left: 0, height: 30 }, { top: 1, bottom: 29, left: 120, height: 28 },  // one line in two pieces
    { top: 30, bottom: 60, left: 0, height: 30 }, { top: 80, bottom: 110, left: 0, height: 30 },
    { top: 0, bottom: 30, left: 375, height: 30 }, { top: 0, bottom: 0.5, left: 0, height: 0.5 },
  ];
  const scroll = groupLines(rects);
  const paged = groupLines(rects, 375);
  it("joins pieces of a line and, when paged, keeps pages apart", () => {
    expect(scroll.map((l) => [l.top, l.bottom])).toEqual([[0, 30], [30, 60], [80, 110]]);
    expect(paged.map((l) => [l.left, l.top])).toEqual([[0, 0], [0, 30], [0, 80], [375, 0]]);
  });
  it("finds the line under a point, nothing far from text", () => {
    expect(lineAt(scroll, 45)).toBe(1);
    expect(lineAt(scroll, 70)).toBe(1);
    expect(lineAt(scroll, 200)).toBe(-1);
    expect(lineAt(paged, 10, 375)).toBe(3);
  });
  it("steps a line on or back within the page", () => {
    expect(stepLine(paged, 0, 1)).toBe(1);
    expect(stepLine(paged, 2, 1)).toBe(2);
    expect(stepLine(paged, 0, -1)).toBe(0);
    expect(stepLine(paged, -1, 1)).toBe(0);
    expect(stepLine(paged, -1, 1, 375)).toBe(3);
    expect(stepLine(paged, 0, 1, 750)).toBe(-1);
  });
  it("finds the nearest line after the text moves", () => {
    expect(nearestLine(scroll, { top: 33, bottom: 63, left: 0 })).toBe(1);
    expect(nearestLine([], { top: 0, bottom: 1, left: 0 })).toBe(-1);
    expect(nearestLine(scroll, undefined)).toBe(-1);
  });
});
