import { describe, expect, it } from "vitest";
import { cleanSeries, filterBySeries, foldSeries, seriesHref, seriesList } from "@/lib/seriesShelf";

const works = [
  { title: "Placeholder Work One", series: "Placeholder Series" },
  { title: "Placeholder Work Two", series: " placeholder  series " },
  { title: "Placeholder Work Three", series: "Another Placeholder Series" },
  { title: "Placeholder Work Four", series: null },
  { title: "Placeholder Work Five", series: "   " },
];

describe("series in the Writer's Room (L10)", () => {
  it("folds case and spacing like Send to Chainline's memory", () => {
    expect(foldSeries("  Placeholder   Series ")).toBe("placeholder series");
    expect(foldSeries(null)).toBe("");
  });
  it("lists every series once, with its count, the name as first written", () => {
    expect(seriesList(works)).toEqual([{ name: "Another Placeholder Series", count: 1 }, { name: "Placeholder Series", count: 2 }]);
    expect(seriesList([{ series: null }])).toEqual([]);
  });
  it("shows one series at a time, or every work", () => {
    expect(filterBySeries(works, "PLACEHOLDER series").map((w) => w.title)).toEqual(["Placeholder Work One", "Placeholder Work Two"]);
    expect(filterBySeries(works, "")).toHaveLength(5);
    expect(filterBySeries(works, "No Such Series")).toEqual([]);
  });
  it("tidies the ?series= value", () => {
    expect(cleanSeries(undefined)).toBe("");
    expect(cleanSeries(["  A  b ", "c"])).toBe("A b");
    expect(cleanSeries("x".repeat(300))).toHaveLength(120);
  });
  it("links keep a title search and land on the shelves", () => {
    expect(seriesHref("Placeholder Series")).toBe("/writers-room?series=Placeholder+Series#shelves");
    expect(seriesHref("Placeholder Series", "two")).toBe("/writers-room?find=two&series=Placeholder+Series#shelves");
    expect(seriesHref("")).toBe("/writers-room#shelves");
  });
});
