import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { actionForKey, SHORTCUTS, shortcutsFor } from "@/lib/readerKeys";

describe("reading-room keys", () => {
  it("maps the documented keys", () => {
    expect(actionForKey({ key: "ArrowRight" }, false)).toBe("nextPage");
    expect(actionForKey({ key: "ArrowLeft" }, false)).toBe("prevPage");
    expect(actionForKey({ key: "c" }, false)).toBe("contents");
    expect(actionForKey({ key: "P" }, false)).toBe("layout");
    expect(actionForKey({ key: "+" }, false)).toBe("larger");
    expect(actionForKey({ key: "=" }, false)).toBe("larger");
    expect(actionForKey({ key: "-" }, false)).toBe("smaller");
    expect(actionForKey({ key: "b" }, false)).toBe("bookmark");
    expect(actionForKey({ key: "n" }, false)).toBe("note");
    expect(actionForKey({ key: "?" }, false)).toBe("help");
    expect(actionForKey({ key: "x" }, false)).toBeNull();
  });
  it("leaves browser shortcuts alone", () => {
    expect(actionForKey({ key: "c", ctrlKey: true }, false)).toBeNull();
    expect(actionForKey({ key: "p", metaKey: true }, false)).toBeNull();
    expect(actionForKey({ key: "-", altKey: true }, false)).toBeNull();
  });
  it("has no bookmark or note keys in the proof copy, and the card says so", () => {
    expect(actionForKey({ key: "b" }, true)).toBeNull();
    expect(actionForKey({ key: "n" }, true)).toBeNull();
    expect(actionForKey({ key: "c" }, true)).toBe("contents");
    expect(shortcutsFor(true).map((s) => s.label)).not.toContain("Bookmark here");
    expect(shortcutsFor(false)).toHaveLength(SHORTCUTS.length);
  });
  it("ignores keys typed into notes, inputs and the help card itself", () => {
    const src = readFileSync(new URL("../components/ReaderView.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/closest\("textarea, input, select, \[contenteditable\], dialog"\)/);
    expect(src).toContain('aria-haspopup="dialog"');
  });
});

describe("C66 the keys card mentions the Contents extras", async () => {
  const { shortcutsFor } = await import("@/lib/readerKeys");
  it("outside the proof copy the C line names time left and Go to your bookmark", () => {
    const c = shortcutsFor(false).find((s) => s.action === "contents")!;
    expect(c.label).toContain("time left in the book");
    expect(c.label).toContain("Go to your bookmark");
  });
  it("the proof copy's card doesn't mention bookmarks at all", () => {
    expect(shortcutsFor(true).some((s) => /bookmark/i.test(s.label))).toBe(false);
  });
});

describe("L33 '/' finds in this work", () => {
  it("maps '/' to find, in the proof copy too, and not with Ctrl/Alt/Meta", () => {
    expect(actionForKey({ key: "/" }, false)).toBe("find");
    expect(actionForKey({ key: "/" }, true)).toBe("find");
    expect(actionForKey({ key: "/", ctrlKey: true }, false)).toBeNull();
    expect(actionForKey({ key: "/", metaKey: true }, true)).toBeNull();
    expect(actionForKey({ key: "?" }, false)).toBe("help");
  });
  it("the keys card lists it, in the proof copy too", () => {
    for (const proof of [false, true]) {
      const f = shortcutsFor(proof).find((s) => s.action === "find");
      expect(f?.keys).toEqual(["/"]);
      expect(f?.label).toContain("Find in this work");
    }
  });
  it("opens the contents and puts the cursor in the find box, and the box names its key", () => {
    const src = readFileSync(new URL("../components/ReaderView.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/a === "find"[\s\S]{0,400}open = true[\s\S]{0,300}#find-in-work[\s\S]{0,120}focus\(\)/);
    const box = readFileSync(new URL("../components/FindInWork.tsx", import.meta.url), "utf8");
    expect(box).toContain('aria-keyshortcuts="/"');
  });
});

describe("L37 '[' and ']' step through the found places", () => {
  it("maps '[' and ']', in the proof copy too, not with Ctrl/Alt/Meta, and leaves N for a margin note", () => {
    for (const proof of [false, true]) {
      expect(actionForKey({ key: "]" }, proof)).toBe("nextFound");
      expect(actionForKey({ key: "[" }, proof)).toBe("prevFound");
      expect(actionForKey({ key: "]", ctrlKey: true }, proof)).toBeNull();
      expect(actionForKey({ key: "[", altKey: true }, proof)).toBeNull();
    }
    expect(actionForKey({ key: "n" }, false)).toBe("note");
  });
  it("the keys card lists them, in the proof copy too", () => {
    for (const proof of [false, true]) {
      const f = shortcutsFor(proof).find((s) => s.action === "nextFound");
      expect(f?.keys).toEqual(["[", "]"]);
      expect(f?.label).toBe("Previous or next found place (after a find)");
    }
  });
  it("only steps while the found-places bar shows, and its buttons carry the keys", () => {
    const src = readFileSync(new URL("../components/ReaderView.tsx", import.meta.url), "utf8");
    expect(src).toContain('else if (a === "prevFound" || a === "nextFound") { if (run) stepRun(a === "prevFound" ? -1 : 1); }');
    expect(src).toContain('aria-keyshortcuts="["');
    expect(src).toContain('aria-keyshortcuts="]"');
  });
});

describe("L62 ruler keys", () => {
  it("↑ and ↓ move the ruler only with it on", () => {
    expect(actionForKey({ key: "ArrowDown" }, false)).toBeNull();
    expect(actionForKey({ key: "ArrowDown" }, false, true)).toBe("nextLine");
    expect(actionForKey({ key: "ArrowUp" }, true, true)).toBe("prevLine");
    expect(actionForKey({ key: "ArrowUp", shiftKey: true }, false, true)).toBeNull();
    expect(actionForKey({ key: "ArrowUp", ctrlKey: true }, false, true)).toBeNull();
  });
});
