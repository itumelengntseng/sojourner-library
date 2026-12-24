import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findRunLabel, makeFindRun, parseFindRun, stepFindRun } from "@/lib/engine/find";

const hits = [{ position: 1, paragraph: 2 }, { position: 1, paragraph: 5 }, { position: 3, paragraph: 0 }];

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
