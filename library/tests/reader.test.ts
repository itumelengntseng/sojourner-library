import { describe, expect, it } from "vitest";
import { getWork } from "@/lib/catalogue";
import { countWords } from "@/lib/engine/readingTime";
import {
  bookmarkOffset, cleanNote, locateBookmark, normaliseSelection, notesByParagraph, paragraphAtWord,
  parseSettings, nextLineSpacing, LINE_HEIGHT, segmentParagraph, splitParagraphs, wordsBeforeChapter, DEFAULT_SETTINGS, FONT_MAX,
  resetPlan, sameSettings, RESET_UNDO_MS, nextTextWidth, TEXT_WIDTH_REM, startingSettings,
} from "@/lib/reader";

const body = "First line here.\n\n  Second para\nstill second.\n\n\nThird one.";

describe("paragraphs", () => {
  it("splits on blank lines and keeps exact offsets", () => {
    const ps = splitParagraphs(body);
    expect(ps.map((p) => p.text)).toEqual(["First line here.", "Second para\nstill second.", "Third one."]);
    for (const p of ps) expect(body.slice(p.start, p.end)).toBe(p.text);
    expect(ps.map((p) => p.wordsBefore)).toEqual([0, 3, 7]);
  });
  it("handles the placeholder catalogue", () => {
    const ch = getWork("placeholder-work-one")!.chapters[0];
    const ps = splitParagraphs(ch.body);
    expect(ps).toHaveLength(12);
    const last = ps[ps.length - 1];
    expect(last.wordsBefore + countWords(last.text)).toBe(countWords(ch.body));
  });
});

describe("bookmarks", () => {
  const chapters = [{ position: 1, words: 100 }, { position: 2, words: 50 }, { position: 3, words: 80 }];
  it("counts words before a chapter", () => {
    expect(wordsBeforeChapter(chapters, 1)).toBe(0);
    expect(wordsBeforeChapter(chapters, 3)).toBe(150);
  });
  it("round-trips a paragraph to a work offset and back", () => {
    const ps = splitParagraphs(body);
    const off = bookmarkOffset(chapters, 2, ps[2]);
    expect(off).toBe(107);
    const at = locateBookmark(chapters, off);
    expect(at).toEqual({ position: 2, wordsIntoChapter: 7 });
    expect(paragraphAtWord(ps, at.wordsIntoChapter)).toBe(2);
  });
  it("puts an offset past the end on the last chapter", () => {
    expect(locateBookmark(chapters, 999)).toEqual({ position: 3, wordsIntoChapter: 80 });
  });
});

describe("highlights", () => {
  const p = splitParagraphs("abcdefghij")[0];
  it("cuts a paragraph into runs", () => {
    const segs = segmentParagraph(p, [{ id: "h", start: 2, end: 5, colour: "ochre" }]);
    expect(segs.map((s) => [s.text, s.highlight?.id ?? null])).toEqual([["ab", null], ["cde", "h"], ["fghij", null]]);
  });
  it("clips highlights to the paragraph and lets later ones win overlaps", () => {
    const segs = segmentParagraph(p, [
      { id: "a", start: -5, end: 4, colour: "sky" },
      { id: "b", start: 3, end: 50, colour: "lamplight" },
    ]);
    expect(segs.map((s) => [s.text, s.highlight?.id])).toEqual([["abc", "a"], ["defghij", "b"]]);
  });
  it("normalises selections, trimming spaces and reversing backwards drags", () => {
    expect(normaliseSelection("  hello  ", 9, 0)).toEqual({ start: 2, end: 7 });
    expect(normaliseSelection("   ", 0, 3)).toBeNull();
    expect(normaliseSelection("abc", 1, 99)).toEqual({ start: 1, end: 3 });
  });
});

describe("margin notes", () => {
  it("cleans and bounds note text", () => {
    expect(cleanNote("  a thought \r\n")).toBe("a thought");
    expect(cleanNote("   ")).toBeNull();
    expect(cleanNote("x".repeat(10_001))).toBeNull();
  });
  it("files notes beside their paragraph, oldest first", () => {
    const ps = splitParagraphs(body);
    const map = notesByParagraph(ps, [
      { id: "2", anchor: ps[1].start, body: "later", createdAt: 2 },
      { id: "1", anchor: ps[1].start, body: "earlier", createdAt: 1 },
      { id: "3", anchor: 0, body: "top", createdAt: 3 },
    ]);
    expect(map.get(1)!.map((n) => n.id)).toEqual(["1", "2"]);
    expect(map.get(0)!.map((n) => n.id)).toEqual(["3"]);
  });
});

describe("reader settings", () => {
  it("falls back to defaults on junk", () => {
    expect(parseSettings("nope")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it("keeps valid choices and clamps the font size", () => {
    expect(parseSettings(JSON.stringify({ theme: "sepia", layout: "paged", fontSize: 99 })))
      .toEqual({ theme: "sepia", layout: "paged", fontSize: FONT_MAX, keepScreenOn: false, lineSpacing: "standard", ruler: false, textWidth: "standard" });
    expect(parseSettings(JSON.stringify({ keepScreenOn: true })).keepScreenOn).toBe(true);
    expect(parseSettings(JSON.stringify({ keepScreenOn: "yes" })).keepScreenOn).toBe(false);
    expect(parseSettings(JSON.stringify({ theme: "neon" })).theme).toBe("dark");
  });
});

describe("L60 line spacing", () => {
  it("keeps a valid step and falls back to Standard", () => {
    expect(parseSettings(JSON.stringify({ lineSpacing: "open" })).lineSpacing).toBe("open");
    expect(parseSettings(JSON.stringify({ lineSpacing: "close" })).lineSpacing).toBe("close");
    expect(parseSettings(JSON.stringify({ lineSpacing: "huge" })).lineSpacing).toBe("standard");
    expect(DEFAULT_SETTINGS.lineSpacing).toBe("standard");
  });
  it("cycles Close → Standard → Open → Close, opening up from Standard", () => {
    expect(nextLineSpacing("standard")).toBe("open");
    expect(nextLineSpacing("open")).toBe("close");
    expect(nextLineSpacing("close")).toBe("standard");
    expect(LINE_HEIGHT.close).toBeLessThan(LINE_HEIGHT.standard);
    expect(LINE_HEIGHT.standard).toBe(1.625);
    expect(LINE_HEIGHT.open).toBeGreaterThanOrEqual(1.5 * 1.25);
  });
});

describe("L64: Reset reading settings", () => {
  const changed = { ...DEFAULT_SETTINGS, theme: "light" as const, layout: "paged" as const, fontSize: 24, keepScreenOn: true, lineSpacing: "open" as const, ruler: true };
  it("keeps what the reader had for Undo, and says so", () => {
    const plan = resetPlan(changed);
    expect(plan.undo).toEqual(changed);
    expect(plan.undo).not.toBe(changed);
    expect(plan.message).toContain(`Undo within ${RESET_UNDO_MS / 1000} seconds`);
  });
  it("does nothing at the defaults", () => {
    expect(resetPlan(DEFAULT_SETTINGS).undo).toBeNull();
    expect(resetPlan({ ...DEFAULT_SETTINGS }).message).toMatch(/already/);
  });
  it("a single changed setting is enough to reset", () => {
    for (const patch of [{ theme: "sepia" }, { layout: "paged" }, { fontSize: 20 }, { keepScreenOn: true }, { lineSpacing: "close" }, { ruler: true }, { textWidth: "wide" }] as const) {
      expect(resetPlan({ ...DEFAULT_SETTINGS, ...patch }).undo).not.toBeNull();
    }
  });
  it("compares every field", () => {
    expect(sameSettings(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS })).toBe(true);
    expect(sameSettings(DEFAULT_SETTINGS, changed)).toBe(false);
    expect(parseSettings(JSON.stringify(DEFAULT_SETTINGS))).toEqual(DEFAULT_SETTINGS);
  });
});

describe("L65: text width", () => {
  it("steps Narrow → Standard → Wide and round again", () => {
    expect(nextTextWidth("narrow")).toBe("standard");
    expect(nextTextWidth("standard")).toBe("wide");
    expect(nextTextWidth("wide")).toBe("narrow");
  });
  it("keeps Standard at the room's long-standing width, Narrow narrower and Wide wider", () => {
    expect(TEXT_WIDTH_REM.standard).toBe(48);
    expect(TEXT_WIDTH_REM.narrow).toBeLessThan(48);
    expect(TEXT_WIDTH_REM.wide).toBeGreaterThan(48);
  });
  it("is kept with the settings, and anything else reads as Standard", () => {
    expect(parseSettings(JSON.stringify({ textWidth: "wide" })).textWidth).toBe("wide");
    expect(parseSettings(JSON.stringify({ textWidth: "narrow" })).textWidth).toBe("narrow");
    expect(parseSettings(JSON.stringify({ textWidth: "huge" })).textWidth).toBe("standard");
    expect(parseSettings(null).textWidth).toBe("standard");
  });
});

describe("L66: where the reading room's settings start", () => {
  const local = { ...DEFAULT_SETTINGS, theme: "sepia" as const, fontSize: 22 };
  it("preview mode (no server copy): this browser's, nothing handed on", () => {
    expect(startingSettings(local, null)).toEqual({ settings: local, keepLocal: false });
    expect(startingSettings(local, undefined)).toEqual({ settings: local, keepLocal: false });
  });
  it("a card holder's kept settings win over this browser's, checked again", () => {
    const kept = { ...DEFAULT_SETTINGS, theme: "light" as const, textWidth: "wide" as const };
    expect(startingSettings(local, { kept })).toEqual({ settings: kept, keepLocal: false });
    const odd = { ...kept, fontSize: 99 } as typeof kept;
    expect(startingSettings(local, { kept: odd }).settings.fontSize).toBe(FONT_MAX);
  });
  it("with none kept yet, this browser's are handed on only if they aren't the defaults", () => {
    expect(startingSettings(local, { kept: null })).toEqual({ settings: local, keepLocal: true });
    expect(startingSettings(DEFAULT_SETTINGS, { kept: null })).toEqual({ settings: DEFAULT_SETTINGS, keepLocal: false });
  });
});
