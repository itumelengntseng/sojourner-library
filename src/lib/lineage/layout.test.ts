import { describe, it, expect } from "vitest";
import { parseLineage } from "./model";
import { layoutLineage, COL, ROW } from "./layout";

// Placeholder fixture — not canon.
const l = parseLineage(`
eras: [{ id: e1, label: "Era One" }, { id: e2, label: "Era Two" }, { id: e3, label: "Unused" }]
people:
  - { id: a, name: A, era: e1 }
  - { id: b, name: B, era: e1 }
  - { id: x, name: X, era: e1 }
  - { id: c, name: C, era: e2 }
  - { id: d, name: D, era: e2 }
  - { id: s, name: S, era: e2 }
  - { id: y, name: Y, era: e2 }
links:
  - { spouse: [a, b] }
  - { parent: a, child: c }
  - { parent: b, child: c }
  - { parent: x, child: y }
  - { parent: a, child: d }
  - { spouse: [d, s] }
`);

describe("layoutLineage", () => {
  const out = layoutLineage(l);
  const n = (id: string) => out.nodes.find((x) => x.id === id)!;
  it("puts children one row below parents", () => {
    expect(n("a").y).toBe(ROW / 2);
    expect(n("c").y).toBe(ROW + ROW / 2);
  });
  it("keeps spouses side by side", () => {
    expect(Math.abs(n("a").x - n("b").x)).toBe(COL);
    expect(Math.abs(n("d").x - n("s").x)).toBe(COL);
  });
  it("orders children under their parents (no crossing for this fixture)", () => {
    expect(n("c").x).toBeLessThan(n("y").x);
    expect(n("d").x).toBeLessThan(n("y").x);
  });
  it("never overlaps two people", () => {
    const keys = out.nodes.map((x) => `${x.x},${x.y}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("builds edges and era bands (skipping empty eras)", () => {
    expect(out.edges).toHaveLength(6);
    expect(out.edges.find((e) => e.kind === "parent" && e.to === "c")!.d).toMatch(/^M[\d.]+ [\d.]+ V[\d.]+ H[\d.]+ V[\d.]+$/);
    expect(out.bands.map((b) => [b.era, b.y0, b.y1])).toEqual([["e1", 0, ROW], ["e2", ROW, 2 * ROW]]);
    expect(out.width).toBe(4 * COL);
    expect(out.height).toBe(2 * ROW);
  });
  it("handles an empty lineage", () => {
    expect(layoutLineage({ eras: [], people: [], links: [] })).toEqual({ nodes: [], edges: [], bands: [], width: 0, height: 0 });
  });
});
