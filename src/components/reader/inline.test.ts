import { describe, it, expect } from "vitest";
import { inlineRuns, segments } from "./inline";
import { countWords } from "@/lib/manuscripts/words";
import { loadLocalManuscripts } from "@/lib/manuscripts/local-source";

describe("inline rendering", () => {
  it("parses emphasis, strong and links", () => {
    expect(inlineRuns("a *b* **c** [d](x)")).toEqual([
      { text: "a " }, { text: "b", em: true }, { text: " " }, { text: "c", strong: true }, { text: " " }, { text: "d" },
    ]);
  });
  it("numbers words from the block start", () => {
    const s = segments("Hello, *dear* world.", 10).filter((x) => x.word !== undefined);
    expect(s.map((x) => [x.text, x.word])).toEqual([["Hello", 10], ["dear", 11], ["world", 12]]);
  });
  it.each(["plain words here", "_It_ was don’t **bold** [link](u) ![i](p) end", "under_score and <b>tag</b> `code`"])(
    "word segments match countWords: %s",
    (t) => expect(segments(t, 0).filter((x) => x.word !== undefined).length).toBe(countWords(t)),
  );
  it("matches parser counts on every sample block", async () => {
    for (const m of await loadLocalManuscripts())
      for (const c of m.chapters)
        for (const b of c.blocks)
          if (b.kind !== "break") expect(segments(b.text, b.wordStart).filter((x) => x.word !== undefined).length).toBe(b.wordCount);
  });
});
