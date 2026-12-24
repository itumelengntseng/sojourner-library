import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// L28: the Writer's Room finds a word or phrase across every work, with the sentence around each place.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => null }));

import { csvCell, findQuery, findSentences, findSpans, roomFindCsv, roomFindFilename, roomFindPerWork, roomFindSummary, sentenceAround } from "@/lib/engine/find";
import { findAcrossWorks } from "@/lib/roomFind";

const works = [
  { slug: "b", title: "Work B", chapters: [{ position: 1, title: "One", body: "The road. A road, and a road again!\n\nNothing here." }] },
  { slug: "a", title: "Work A", chapters: [{ position: 2, title: "Two", body: "He said: \u201cThe Road\u2019s end.\u201d Then he left." }, { position: 1, title: "One", body: "No roads." }] },
];

describe("finding a phrase across the works, with its sentence (L28)", () => {
  it("knows where each word stands in the paragraph, accents and curly apostrophes included", () => {
    expect(findSpans("Ça va, l\u2019homme—well-known")).toEqual([
      { word: "ca", start: 0, end: 2 }, { word: "va", start: 3, end: 5 }, { word: "l'homme", start: 7, end: 14 },
      { word: "well", start: 15, end: 19 }, { word: "known", start: 20, end: 25 },
    ]);
  });
  it("gives the sentence around the words, and cuts a long one to about 280 characters around them", () => {
    const t = "He went. The old man said hello to me! Then left.";
    expect(sentenceAround(t, 17, 25)).toEqual({ sentence: "The old man said hello to me!", at: [8, 16] });
    const long = "A " + "long ".repeat(100) + "target " + "tail ".repeat(100) + ".";
    const s = sentenceAround(long, long.indexOf("target"), long.indexOf("target") + 6);
    expect(s.sentence.slice(s.at[0], s.at[1])).toBe("target");
    expect(s.sentence.length).toBeLessThanOrEqual(300);
    expect(s.sentence.startsWith("…") && s.sentence.endsWith("…")).toBe(true);
  });
  it("lists every place in shelf order then reading order, one line per sentence, with chapter and paragraph", () => {
    const r = findSentences(works, findQuery("ROAD")!);
    expect(r.lines.map((l) => [l.slug, l.position, l.paragraph, l.sentence, l.sentence.slice(...l.at)])).toEqual([
      ["b", 1, 0, "The road.", "road"],
      ["b", 1, 0, "A road, and a road again!", "road"],
      ["a", 1, 0, "No roads.", "roads"],
      ["a", 2, 0, "He said: \u201cThe Road\u2019s end.\u201d", "Road\u2019s"],
    ]);
    expect(r.found).toBe(5);
    expect(r.works).toBe(2);
    expect(findSentences(works, findQuery("road")!, 2).lines).toHaveLength(2);
    expect(roomFindSummary("road", r)).toBe("“road” is found 5 times in 2 works; 4 sentences below.");
    expect(roomFindSummary(" zebra ", findSentences(works, ["zebra"]))).toBe("“zebra” isn't in any work on the shelves.");
  });
  it("looks in the placeholder works in preview, and refuses a bad query", async () => {
    const r = await findAcrossWorks("manuscript arrives");
    expect(r.ok && r.result.works).toBe(3);
    expect(r.ok && r.result.lines[0]).toMatchObject({ slug: "placeholder-work-one", position: 1, paragraph: 0, sentence: "This passage holds the place of a chapter until the manuscript arrives from the author." });
    expect(await findAcrossWorks("a")).toEqual({ ok: false, error: "Write a word or a short phrase, 2 to 60 characters." });
  });
  it("sits in the Writer's Room, opens each place in the proof copy, and reads every work's chapters (owner-only)", () => {
    expect(readFileSync("app/writers-room/page.tsx", "utf8")).toContain("<FindAcrossWorks works={room.works.map((w) => ({ slug: w.slug, title: w.title, chapters: (room.shelf?.[w.slug]?.chapters ?? []).filter((c) => !c.archived)");
    expect(readFileSync("components/FindAcrossWorks.tsx", "utf8")).toContain("href={`/works/${l.slug}/proof?ch=${l.position}&para=${l.paragraph}`}");
    const lib = readFileSync("lib/roomFind.ts", "utf8");
    expect(lib).toContain("const { supabase, reason } = await ownerClient();");
    expect(lib).toContain('if (reason !== "preview" && !supabase) return { ok: false, error: "This is kept for the Keeper of the Library." };');
  });
  it("downloads the lines on screen as a spreadsheet file, then the full count; formula-safe cells (L29)", () => {
    const r = findSentences(works, findQuery("road")!);
    const csv = roomFindCsv(" road ", r);
    expect(csv.startsWith("\ufeffwork,chapter,paragraph,sentence\r\n")).toBe(true);
    const rows = csv.slice(1).trimEnd().split("\r\n");
    expect(rows).toEqual([
      "work,chapter,paragraph,sentence",
      "Work B,One,1,The road.",
      "Work B,One,1,\"A road, and a road again!\"",
      "Work A,One,1,No roads.",
      "Work A,Two,1,He said: \u201cThe Road\u2019s end.\u201d",
      "",
      "“road” found 5 times in 2 works; 4 sentences listed",
      "Work B 3 · Work A 2",
    ]);
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("-1, then")).toBe("\"'-1, then\"");
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(roomFindFilename("The Road\u2019s  end", new Date("2026-12-23T10:00:00Z"))).toBe("writers-room-find-the-road-s-end-2026-12-23.csv");
    expect(roomFindFilename("?!", new Date("2026-12-23T10:00:00Z"))).toBe("writers-room-find-words-2026-12-23.csv");
    expect(readFileSync("components/FindAcrossWorks.tsx", "utf8")).toContain("roomFindCsv(found.query, found.result)");
  });
  it("can look in one work only, named in the count and the download (L31)", async () => {
    const one = await findAcrossWorks("manuscript arrives", "placeholder-work-two");
    expect(one.ok && one.result.work).toBe("Placeholder Work Two");
    expect(one.ok && one.result.works).toBe(1);
    expect(one.ok && one.result.lines.every((l) => l.slug === "placeholder-work-two")).toBe(true);
    const every = await findAcrossWorks("manuscript arrives", "");
    expect(every.ok && every.result.work).toBeUndefined();
    expect(every.ok && every.result.works).toBe(3);
    expect(await findAcrossWorks("manuscript", "no-such-work")).toEqual({ ok: false, error: "No such work." });
    expect(await findAcrossWorks("manuscript", 3)).toEqual({ ok: false, error: "No such work." });
    const r = { ...findSentences(works, ["road"]), work: "Work B" };
    expect(roomFindSummary("road", r)).toBe("“road” is found 5 times in Work B; 4 sentences below.");
    expect(roomFindSummary("zebra", { lines: [], found: 0, works: 0, work: "Work B" })).toBe("“zebra” isn't in Work B.");
    expect(roomFindCsv("road", r).trimEnd().split("\r\n").at(-1)).toBe("“road” found 5 times in Work B; 4 sentences listed");
  });
});

describe("L34 how many times in each work", () => {
  const works = [
    { slug: "b", title: "Work B", chapters: [{ position: 1, title: "One", body: "The road.\n\nA road, and a road again!" }] },
    { slug: "c", title: "Work C", chapters: [{ position: 1, title: "One", body: "Nothing here." }] },
    { slug: "a", title: "Work A", chapters: [{ position: 2, title: "Two", body: "He said: \u201cThe Road\u2019s end.\u201d" }, { position: 1, title: "One", body: "No roads." }] },
  ];
  it("counts each work with a hit, in the order searched, from the full count rather than the lines shown", () => {
    const r = findSentences(works, findQuery("road")!, 1);
    expect(r.lines).toHaveLength(1);
    expect(r.perWork).toEqual([{ slug: "b", title: "Work B", found: 3 }, { slug: "a", title: "Work A", found: 2 }]);
    expect(r.works).toBe(2);
    expect(r.perWork!.reduce((n, w) => n + w.found, 0)).toBe(r.found);
    expect(roomFindPerWork(r)).toBe("Work B 3 · Work A 2");
  });
  it("says nothing for one work, or no hits, and the download follows", () => {
    const r = findSentences(works, findQuery("road")!);
    expect(roomFindPerWork({ ...r, work: "Work B" })).toBe("");
    expect(roomFindCsv("road", { ...r, work: "Work B" }).trimEnd().split("\r\n").at(-1)).toBe("“road” found 5 times in Work B; 4 sentences listed");
    const none = findSentences(works, findQuery("zebra")!);
    expect(none.perWork).toEqual([]);
    expect(roomFindPerWork(none)).toBe("");
    expect(roomFindCsv("zebra", none).trimEnd().split("\r\n").at(-1)).toBe("“zebra” found 0 times in 0 works; 0 sentences listed");
  });
  it("the Writer's Room shows the line under the count, not when looking in one work", () => {
    const src = readFileSync("components/FindAcrossWorks.tsx", "utf8");
    expect(src).toContain("data-room-find-per-work");
    expect(src).toMatch(/found\.result\.perWork && !found\.result\.work/);
  });
});

describe("L36 one chapter of the chosen work", () => {
  it("looks in one chapter only, by position, and names it in the count and the download", async () => {
    const all = await findAcrossWorks("manuscript arrives", "placeholder-work-one");
    const one = await findAcrossWorks("manuscript arrives", "placeholder-work-one", 2);
    expect(one.ok && one.result.work).toBe("Placeholder Work One");
    expect(one.ok && one.result.chapter).toBe("Chapter 2");
    expect(one.ok && one.result.lines.length > 0 && one.result.lines.every((l) => l.position === 2)).toBe(true);
    expect(one.ok && all.ok && one.result.found < all.result.found).toBe(true);
    expect(one.ok && roomFindSummary("manuscript arrives", one.result)).toMatch(/^“manuscript arrives” is found \d+ times in Placeholder Work One, Chapter 2/);
    expect(one.ok && roomFindCsv("manuscript arrives", one.result).trimEnd().split("\r\n").at(-1)).toMatch(/^"“manuscript arrives” found \d+ times in Placeholder Work One, Chapter 2; \d+ sentences? listed"$/);
    expect(one.ok && roomFindPerWork(one.result)).toBe("");
    const asText = await findAcrossWorks("manuscript arrives", "placeholder-work-one", "2");
    expect(asText.ok && asText.result.found).toBe(one.ok && one.result.found);
  });
  it("every chapter when none is given; the count says no chapter", async () => {
    const r = await findAcrossWorks("manuscript arrives", "placeholder-work-one", "");
    expect(r.ok && r.result.chapter).toBeUndefined();
    expect(r.ok && new Set(r.result.lines.map((l) => l.position)).size > 1).toBe(true);
  });
  it("refuses a chapter without one work, a chapter that isn't there, and a bad one", async () => {
    const no = { ok: false, error: "No such chapter." };
    expect(await findAcrossWorks("manuscript", "", 1)).toEqual(no);
    expect(await findAcrossWorks("manuscript", "placeholder-work-one", 999)).toEqual(no);
    expect(await findAcrossWorks("manuscript", "placeholder-work-one", 1.5)).toEqual(no);
    expect(await findAcrossWorks("manuscript", "placeholder-work-one", -1)).toEqual(no);
    expect(await findAcrossWorks("manuscript", "placeholder-work-one", "x")).toEqual(no);
    expect(await findAcrossWorks("manuscript", "placeholder-work-one", {})).toEqual(no);
  });
  it("says it isn't in that chapter when it isn't", () => {
    const r = { lines: [], found: 0, works: 0, work: "Work B", chapter: "One" };
    expect(roomFindSummary("zebra", r)).toBe("“zebra” isn't in Work B, One.");
  });
  it("the form offers the chosen work's chapters, resets with the work, and the library reads only that chapter", () => {
    const ui = readFileSync("components/FindAcrossWorks.tsx", "utf8");
    expect(ui).toContain('<option value="">Every chapter</option>');
    expect(ui).toContain('onChange={(e) => { setWork(e.target.value); setChapter(""); }}');
    expect(ui).toContain('<label htmlFor="find-chapter" className="sr-only">Chapter</label>');
    expect(readFileSync("lib/roomFind.ts", "utf8")).toContain('if (ch !== null) pickCh = pickCh.eq("position", ch);');
  });
});
