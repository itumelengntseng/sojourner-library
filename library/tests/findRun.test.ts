import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findRunChapter, findRunLabel, makeFindRun, parseFindRun, stepFindRun } from "@/lib/engine/find";

const hits = [{ position: 1, paragraph: 2 }, { position: 1, paragraph: 5 }, { position: 3, paragraph: 0 }];

describe("L41 the found-places bar names the chapter", () => {
  it("adds the title of the chapter the run stands in, and nothing when it isn't known", () => {
    const r = makeFindRun("w", "road", hits, 2)!;
    const chapters = [{ position: 1, title: "One" }, { position: 3, title: "Three" }];
    expect(findRunChapter(r, chapters)).toBe("Three");
    expect(findRunLabel(r, findRunChapter(r, chapters))).toBe("“road”: found place 3 of 3 · Three");
    expect(findRunLabel({ ...r, i: 0 }, findRunChapter({ ...r, i: 0 }, chapters))).toBe("“road”: found place 1 of 3 · One");
    expect(findRunChapter(r, [{ position: 1, title: "One" }])).toBeUndefined();
    expect(findRunLabel(r, "  ")).toBe("“road”: found place 3 of 3");
    expect(readFileSync("components/ReaderView.tsx", "utf8")).toContain("{findRunLabel(run, findRunChapter(run, chapters))}");
  });
});

describe("L35 stepping through found places", () => {
  it("makes a run at the hit opened, and steps on and back within it", () => {
    const r = makeFindRun("w", "the  Road", hits, 1)!;
    expect(r).toEqual({ slug: "w", query: "the  Road", hits: [[1, 2], [1, 5], [3, 0]], i: 1 });
    expect(findRunLabel(r)).toBe("“the Road”: found place 2 of 3");
    expect(stepFindRun(r, 1)).toEqual({ ...r, i: 2 });
    expect(stepFindRun(r, -1)).toEqual({ ...r, i: 0 });
    expect(stepFindRun({ ...r, i: 2 }, 1)).toBeNull();
    expect(stepFindRun({ ...r, i: 0 }, -1)).toBeNull();
  });
  it("refuses an empty search, no hits or a place outside them", () => {
    expect(makeFindRun("w", "a", hits, 0)).toBeNull();
    expect(makeFindRun("w", "road", [], 0)).toBeNull();
    expect(makeFindRun("w", "road", hits, 3)).toBeNull();
  });
  it("reads a kept run safely, for this work only", () => {
    const raw = JSON.stringify(makeFindRun("w", "road", hits, 2));
    expect(parseFindRun(raw, "w")?.i).toBe(2);
    expect(parseFindRun(raw, "other")).toBeNull();
    expect(parseFindRun("{bad", "w")).toBeNull();
    expect(parseFindRun(null, "w")).toBeNull();
    expect(parseFindRun(JSON.stringify({ slug: "w", query: "road", hits: [[1, -1]], i: 0 }), "w")).toBeNull();
    expect(parseFindRun(JSON.stringify({ slug: "w", query: "road", hits: [[1, 2]], i: 4 }), "w")).toBeNull();
  });
  it("the reading room keeps the run in this tab only and offers Previous, Next and Close", () => {
    const fw = readFileSync("components/FindInWork.tsx", "utf8");
    expect(fw).toContain("window.sessionStorage.setItem(FIND_RUN_KEY");
    expect(fw).not.toContain("localStorage.setItem(FIND_RUN_KEY");
    const rv = readFileSync("components/ReaderView.tsx", "utf8");
    expect(rv).toContain("data-find-run");
    for (const b of [">Previous<", ">Next<", ">Close<"]) expect(rv).toContain(b);
  });
});

describe("L38 a line from Find across your works starts the run over that work's places", async () => {
  const { roomFindRun } = await import("@/lib/engine/find");
  const line = (slug: string, position: number, paragraph: number) => ({ slug, title: slug, position, chapter: `Chapter ${position}`, paragraph, sentence: "s", at: [0, 1] as [number, number] });
  const lines = [line("a", 1, 0), line("a", 1, 0), line("a", 1, 3), line("b", 1, 2), line("a", 2, 1)];
  it("runs over that work's places only, one per paragraph, in order, standing at the line opened", () => {
    expect(roomFindRun("road", lines, 2)).toEqual({ slug: "a", query: "road", hits: [[1, 0], [1, 3], [2, 1]], i: 1 });
    expect(roomFindRun("road", lines, 1)?.i).toBe(0);
    expect(roomFindRun("road", lines, 3)).toEqual({ slug: "b", query: "road", hits: [[1, 2]], i: 0 });
  });
  it("none for a line that isn't there, or words that can't be found", () => {
    expect(roomFindRun("road", lines, 9)).toBeNull();
    expect(roomFindRun("a", lines, 0)).toBeNull();
  });
  it("the Writer's Room hands the run and the mark over by this tab's session store when a line is opened", async () => {
    const { readFileSync } = await import("node:fs");
    const ui = readFileSync("components/FindAcrossWorks.tsx", "utf8");
    expect(ui).toContain("onClick={() => handOver(i)}");
    expect(ui).toContain("window.sessionStorage.setItem(FIND_RUN_KEY, JSON.stringify(run));");
    // L45 keeps recent searches in localStorage; the run and the mark never go there
    expect(ui).not.toMatch(/localStorage\.setItem\(FIND_(RUN|MARK)_KEY/);
    expect([...ui.matchAll(/localStorage\.(?:get|set|remove)Item\((\w+)/g)].every((m) => m[1] === "ROOM_RECENT_FINDS_KEY")).toBe(true);
  });
});
