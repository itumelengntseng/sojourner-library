import { describe, expect, it } from "vitest";
import { groupBySeries, shelfGroups } from "@/lib/seriesGroups";

const w = (title: string, series: string | null) => ({ title, series });

describe("series shelves in the halls (L11)", () => {
  it("keeps consecutive works of one series together, folding case and spacing", () => {
    const g = groupBySeries([w("One", null), w("Two", "Placeholder Series"), w("Three", " placeholder  series"), w("Four", "Other Placeholder"), w("Five", null)]);
    expect(g.map((x) => [x.series, x.works.map((y) => y.title)])).toEqual([
      [null, ["One"]], ["Placeholder Series", ["Two", "Three"]], ["Other Placeholder", ["Four"]], [null, ["Five"]],
    ]);
  });
  it("works with no series stand alone, one each", () => {
    expect(groupBySeries([w("One", null), w("Two", "  ")]).map((x) => x.works.length)).toEqual([1, 1]);
  });
  it("labels only the shelf's own order, and only when a series is on it", () => {
    expect(shelfGroups([w("One", "Placeholder Series")], "title")).toBeNull();
    expect(shelfGroups([w("One", null)], "shelf")).toBeNull();
    expect(shelfGroups([w("One", "Placeholder Series")], "shelf")).toEqual([{ series: "Placeholder Series", works: [w("One", "Placeholder Series")] }]);
  });
});
