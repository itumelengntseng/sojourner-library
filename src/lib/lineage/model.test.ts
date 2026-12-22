import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseLineage, filterCanon, generations, applyReveals, LineageError } from "./model";

// Placeholder fixture — not canon.
const fixture = `
eras:
  - { id: era-1, label: "Era One", from: 1900, to: 1940 }
  - { id: era-2, label: "Era Two" }
people:
  - { id: person-a, name: "Person A", era: era-1, canon: both }
  - { id: person-b, name: "Person B", era: era-1, canon: historical }
  - { id: person-c, name: "Person C", era: era-2, canon: composite }
  - { id: person-d, name: "Person D", era: era-2, canon: both, reveal_after: atlas-1 }
links:
  - { parent: person-a, child: person-c }
  - { parent: person-a, child: person-d }
  - { spouse: [person-a, person-b] }
`;

describe("parseLineage", () => {
  it("parses eras, people and links", () => {
    const l = parseLineage(fixture);
    expect(l.people).toHaveLength(4);
    expect(l.links).toContainEqual({ kind: "spouse", a: "person-a", b: "person-b" });
    expect(l.eras[0]).toEqual({ id: "era-1", label: "Era One", from: 1900, to: 1940 });
  });
  it("accepts the empty shipped file", () => {
    const text = fs.readFileSync(path.join(process.cwd(), "content/lineage/lineage.yaml"), "utf8");
    expect(parseLineage(text)).toEqual({ eras: [], people: [], links: [] });
  });
  it("reports every problem at once", () => {
    const bad = `
eras: [{ id: e, label: E }]
people:
  - { id: x, name: X, era: nowhere }
  - { id: x, name: "", era: e, canon: alt }
links:
  - { parent: x, child: ghost }
  - { nonsense: true }
`;
    try {
      parseLineage(bad);
      throw new Error("should fail");
    } catch (e) {
      const p = (e as LineageError).problems.join("\n");
      expect(p).toMatch(/unknown era "nowhere"/);
      expect(p).toMatch(/name is required/);
      expect(p).toMatch(/canon must be/);
      expect(p).toMatch(/duplicate id "x"/);
      expect(p).toMatch(/unknown person "ghost"/);
      expect(p).toMatch(/use \{ parent, child \}/);
    }
  });
  it("rejects ancestry cycles", () => {
    const cyc = `
eras: [{ id: e, label: E }]
people: [{ id: a, name: A, era: e }, { id: b, name: B, era: e }, { id: c, name: C, era: e }]
links: [{ parent: a, child: b }, { parent: b, child: c }, { parent: c, child: a }]
`;
    expect(() => parseLineage(cyc)).toThrow(/loops back on itself: a → b → c → a/);
  });
  it("rejects invalid YAML", () => expect(() => parseLineage("people: [unclosed")).toThrow(LineageError));
});

describe("canon, reveals and generations", () => {
  const l = parseLineage(fixture);
  it("filters by canon (both appears in either)", () => {
    expect(filterCanon(l, "historical").people.map((p) => p.id)).toEqual(["person-a", "person-b", "person-d"]);
    const comp = filterCanon(l, "composite");
    expect(comp.people.map((p) => p.id)).toEqual(["person-a", "person-c", "person-d"]);
    expect(comp.links.some((k) => k.kind === "spouse")).toBe(false);
  });
  it("hides people until their reveal work is finished, except for the owner", () => {
    expect(applyReveals(l, new Set(), false).people.map((p) => p.id)).not.toContain("person-d");
    expect(applyReveals(l, new Set(["atlas-1"]), false).people.map((p) => p.id)).toContain("person-d");
    expect(applyReveals(l, new Set(), true).people).toHaveLength(4);
  });
  it("assigns generations", () => {
    const g = generations(l);
    expect(g.get("person-a")).toBe(0);
    expect(g.get("person-b")).toBe(0);
    expect(g.get("person-c")).toBe(1);
  });
});
