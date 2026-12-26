import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { edgeTapDirection, edgeWidth, TAP_CONTROLS } from "@/lib/edgeTap";

const tap = (over: Partial<Parameters<typeof edgeTapDirection>[0]> = {}) =>
  edgeTapDirection({ pointerType: "touch", x: 0, width: 340, moved: 0, onControl: false, hasSelection: false, ...over });

describe("L58: a tap on the page's edge turns it in the Paged layout", () => {
  it("the right edge turns forward, the left edge back, the middle not at all", () => {
    expect(tap({ x: 335 })).toBe(1);
    expect(tap({ x: 4 })).toBe(-1);
    expect(tap({ x: 170 })).toBe(0);
    expect(tap({ x: 340 - edgeWidth(340) })).toBe(1);
    expect(tap({ x: edgeWidth(340) + 1 })).toBe(0);
  });
  it("the edge is a little over a quarter of the text, at most 140px", () => {
    expect(edgeWidth(340)).toBeCloseTo(95.2);
    expect(edgeWidth(1000)).toBe(140);
  });
  it("a mouse, a drag, a control or a selection turns nothing; a pen does", () => {
    expect(tap({ x: 335, pointerType: "mouse" })).toBe(0);
    expect(tap({ x: 335, moved: 20 })).toBe(0);
    expect(tap({ x: 335, onControl: true })).toBe(0);
    expect(tap({ x: 335, hasSelection: true })).toBe(0);
    expect(tap({ x: 335, width: 0 })).toBe(0);
    expect(tap({ x: 335, pointerType: "pen" })).toBe(1);
  });
  it("highlights, notes, links and buttons are left alone, the reading room uses it on its text, and nothing is stored", () => {
    for (const c of ["a", "button", "mark", "aside", "textarea"]) expect(TAP_CONTROLS).toContain(c);
    const src = readFileSync("components/ReaderView.tsx", "utf8");
    expect(src).toContain("onPointerUp={onTapUp}");
    expect(src).toContain("edgeTapDirection(");
    expect(readFileSync("lib/edgeTap.ts", "utf8")).not.toMatch(/localStorage|sessionStorage/);
  });
});
