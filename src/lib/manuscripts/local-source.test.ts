import { describe, it, expect } from "vitest";
import { loadLocalManuscripts } from "./local-source";
import { groupWorks } from "./catalog";
import { summarize } from "./parse";

describe("placeholder samples", () => {
  it("cover every planned work and are marked placeholder", async () => {
    const all = await loadLocalManuscripts();
    const works = groupWorks(all.map(summarize));
    expect(works.map((w) => w.slug)).toEqual([
      "sojourner-1", "sojourner-2", "sojourner-3", "queenpin", "atlas-1", "atlas-2", "book-of-witnesses", "draft-untitled",
    ]);
    for (const m of all) {
      expect(m.meta.status).toBe("placeholder");
      expect(m.meta.synopsis).toBeUndefined();
      expect(m.chapters.length).toBeGreaterThan(0);
    }
    expect(works.find((w) => w.slug === "sojourner-1")!.versions).toHaveLength(2);
  });
});
