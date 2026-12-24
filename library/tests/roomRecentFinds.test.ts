import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keepRecentFind, parseRecentFinds, RECENT_FINDS_KEY, ROOM_RECENT_FINDS_KEY } from "@/lib/engine/find";

// L45: the Writer's Room's "Find across your works" keeps its last five searches in this browser.
describe("L45 recent searches in Find across your works", () => {
  it("keeps its own list, apart from the reading room's", () => {
    expect(ROOM_RECENT_FINDS_KEY).not.toBe(RECENT_FINDS_KEY);
  });
  it("newest first, the same words move up, five at most", () => {
    let list: string[] = [];
    for (const q of ["one", "two", "three", "four", "five", "six", "TWO "]) list = keepRecentFind(list, q);
    expect(list).toEqual(["TWO", "six", "five", "four", "three"]);
    expect(parseRecentFinds(JSON.stringify(list))).toEqual(list);
    expect(parseRecentFinds("not json")).toEqual([]);
  });
  it("is kept only in this browser, after a search that worked, with Clear; nothing goes to the server", () => {
    const src = readFileSync("components/FindAcrossWorks.tsx", "utf8");
    expect(src).toContain("window.localStorage.getItem(ROOM_RECENT_FINDS_KEY)");
    expect(src).toContain("data-room-find-recent");
    expect(src).toMatch(/if \(!r\.ok\) \{ setSaid\(r\.error\); return; \}[\s\S]*keepRecentFind\(readRecent\(\), q\)/);
    expect(src).toMatch(/Clear<span className="sr-only"> recent searches<\/span>/);
    const actions = readFileSync("app/writers-room/actions.ts", "utf8");
    expect(actions).not.toContain("ROOM_RECENT_FINDS_KEY");
  });
});
