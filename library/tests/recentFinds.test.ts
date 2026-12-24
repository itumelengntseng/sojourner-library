import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keepRecentFind, parseRecentFinds, RECENT_FINDS_KEY, RECENT_FINDS_MAX } from "@/lib/engine/find";

// L32: the reader's last five searches in "Find in this work", kept only in that browser.
describe("recent searches in the reading room (L32)", () => {
  it("puts a new search first, moves a repeat up (any capitals) and keeps five at most", () => {
    expect(keepRecentFind([], "  the   road ")).toEqual(["the road"]);
    expect(keepRecentFind(["road", "clock"], "Clock")).toEqual(["Clock", "road"]);
    expect(keepRecentFind(["a1", "a2", "a3", "a4", "a5"], "new")).toEqual(["new", "a1", "a2", "a3", "a4"]);
    expect(keepRecentFind(["x"], "   ")).toEqual(["x"]);
    expect(RECENT_FINDS_MAX).toBe(5);
  });
  it("reads whatever the browser holds safely", () => {
    expect(parseRecentFinds(null)).toEqual([]);
    expect(parseRecentFinds("not json")).toEqual([]);
    expect(parseRecentFinds('{"a":1}')).toEqual([]);
    expect(parseRecentFinds('["one", 2, "", "three", "4", "5", "6", "7"]')).toEqual(["one", "three", "4", "5", "6"]);
  });
  it("is kept in localStorage only, never sent with the search, with Clear", () => {
    expect(RECENT_FINDS_KEY).toBe("soj:recent-finds");
    const find = readFileSync("components/FindInWork.tsx", "utf8");
    expect(find).toContain("window.localStorage.setItem(RECENT_FINDS_KEY");
    expect(find).toContain("window.localStorage.removeItem(RECENT_FINDS_KEY)");
    expect(find).toContain("findAction(slug, words, proof, onlyHere ? here : undefined)"); // L39: the chapter, never the recent list
    expect(find).toContain('Clear<span className="sr-only"> recent searches</span>');
    expect(readFileSync("app/works/[slug]/read/actions.ts", "utf8")).not.toContain("recent");
  });
});
