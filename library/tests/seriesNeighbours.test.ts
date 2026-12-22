import { describe, expect, it } from "vitest";
import { seriesNeighbours } from "@/lib/seriesNeighbours";

const w = (slug: string, series: string | null) => ({ slug, series });
const shelf = [w("a", null), w("b", "Placeholder Series"), w("c", "placeholder  series "), w("d", "Other"), w("e", "Placeholder Series")];

describe("before and next in the series (L12)", () => {
  it("finds the works on either side in series order, folding case and spacing", () => {
    const n = seriesNeighbours(shelf, "c")!;
    expect([n.series, n.before?.slug, n.next?.slug, n.place, n.of]).toEqual(["placeholder series", "b", "e", 2, 3]);
  });
  it("the first has no before, the last no next", () => {
    expect(seriesNeighbours(shelf, "b")!.before).toBeNull();
    expect(seriesNeighbours(shelf, "e")!.next).toBeNull();
  });
  it("nothing for a work in no series, alone in its series, or not on the shelf", () => {
    expect(seriesNeighbours(shelf, "a")).toBeNull();
    expect(seriesNeighbours(shelf, "d")).toBeNull();
    expect(seriesNeighbours(shelf, "zz")).toBeNull();
  });
});
