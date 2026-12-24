import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// L27: find in this work, from the reading room: CL62's word rules, only while the loan is open (the proof copy always).
const jar: Record<string, string> = {};
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (k in jar ? { value: jar[k] } : undefined) }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => null }));

import { countIn, findInChapters, findInOneChapter, groupFindHits, findQuery, findSummary, findTokens, oneChapter } from "@/lib/engine/find";
import { findInLoan } from "@/lib/readingRoom";
import { PREVIEW_COOKIE, PREVIEW_READER, serializePreviewLoans } from "@/lib/loanDesk";
import { splitParagraphs } from "@/lib/reader";

const chapters = [
  { position: 2, title: "Two", body: "The well-known road.\n\nNothing here.\n\nAnother road, and the road again." },
  { position: 1, title: "One", body: "Ça va? The Author\u2019s desk stood by the roadside.\n\nA manuscript, and manuscripts." },
];

describe("find in this work — the word rules (L27, as Chainline's CL62)", () => {
  it("evens out capitals, accents, apostrophe styles and hyphens", () => {
    expect(findTokens("Ça va? The Author\u2019s well-known desk")).toEqual(["ca", "va", "the", "author's", "well", "known", "desk"]);
    expect(findQuery("  AUTHOR'S   desk ")).toEqual(["author's", "desk"]);
  });
  it("takes 2 to 60 characters of words, and nothing else", () => {
    for (const bad of ["a", "", " ?! ", "x".repeat(61), null, 3, ["ab"]]) expect(findQuery(bad)).toBeNull();
    expect(findQuery("ab")).toEqual(["ab"]);
  });
  it("finds words together and in order; the last may start a longer word (3 letters or more), the middle of a word doesn't count", () => {
    expect(countIn(findTokens("the road, and the road again"), ["the", "road"])).toBe(2);
    expect(countIn(findTokens("the road"), ["road", "the"])).toBe(0);
    expect(countIn(findTokens("roadside"), ["roa"])).toBe(1);
    expect(countIn(findTokens("roadside"), ["ro"])).toBe(0);
    expect(countIn(findTokens("railroad"), ["road"])).toBe(0);
  });
  it("lists each paragraph by chapter in reading order, with the room's paragraph numbers and how many times", () => {
    const r = findInChapters(chapters, findQuery("road")!);
    expect(r.hits).toEqual([
      { position: 1, chapter: "One", paragraph: 0, count: 1 },
      { position: 2, chapter: "Two", paragraph: 0, count: 1 },
      { position: 2, chapter: "Two", paragraph: 2, count: 2 },
    ]);
    expect(splitParagraphs(chapters[0].body)[2].text).toContain("road again");
    expect(r.found).toBe(3);
    expect(r.times).toBe(4);
    expect(findInChapters(chapters, findQuery("the author's desk")!).hits).toEqual([{ position: 1, chapter: "One", paragraph: 0, count: 1 }]);
    expect(findInChapters(chapters, findQuery("road")!, 2)).toMatchObject({ found: 3, hits: [{ position: 1 }, { position: 2 }] });
  });
  it("says how many paragraphs, and when nothing is found", () => {
    expect(findSummary("road", findInChapters(chapters, ["road"]))).toBe("“road” is in 3 paragraphs across 2 chapters.");
    expect(findSummary("road", findInChapters(chapters, ["road"], 2))).toBe("“road” is in 3 paragraphs; the first 2 are below.");
    expect(findSummary(" zebra  ", findInChapters(chapters, ["zebra"]))).toBe("“zebra” isn't in this work.");
  });
});

describe("find in this work — only while the loan is open (L27)", () => {
  it("finds in the work on loan, refuses once there is no open loan, and always in the proof copy", async () => {
    expect(await findInLoan("placeholder-work-two", "manuscript arrives", false)).toEqual({ ok: false, error: expect.stringContaining("isn't on loan to you") });
    const now = Date.now();
    jar[PREVIEW_COOKIE] = serializePreviewLoans([
      { id: "l1", workId: "placeholder-work-two", readerId: PREVIEW_READER, period: "two_weeks", borrowedAt: now - 1000, dueAt: now + 86_400_000, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: 0 } },
    ]);
    const open = await findInLoan("placeholder-work-two", "Manuscript ARRIVES", false);
    expect(open.ok && open.result.found).toBe(40); // 4 chapters of 10 placeholder paragraphs
    expect(open.ok && open.result.hits[0]).toEqual({ position: 1, chapter: "Chapter 1", paragraph: 0, count: 6 });
    expect(JSON.stringify(open)).not.toMatch(/placeholder text/i); // chapters and numbers only, never text
    expect(await findInLoan("placeholder-work-one", "manuscript", false)).toMatchObject({ ok: false });
    expect(await findInLoan("placeholder-work-one", "manuscript", true)).toMatchObject({ ok: true });
    expect(await findInLoan("no-such-work", "manuscript", true)).toEqual({ ok: false, error: "No such work." });
    expect(await findInLoan("placeholder-work-two", "a", false)).toEqual({ ok: false, error: "Write a word or a short phrase, 2 to 60 characters." });
  });
  it("sits at the top of the reading room's Contents, in the proof copy too, and jumps to the paragraph", () => {
    const view = readFileSync("components/ReaderView.tsx", "utf8");
    expect(view).toContain("<FindInWork slug={slug} proof={proof} base={base} here={chapter.position}");
    expect(view).toContain('new URLSearchParams(window.location.search).get("para")');
    const find = readFileSync("components/FindInWork.tsx", "utf8");
    expect(find).toContain("href={`${base}?ch=${h.position}&para=${h.paragraph}`}");
    expect(readFileSync("lib/readingRoom.ts", "utf8")).toContain('.select("chapter_id, body_md").in("chapter_id", list.map((c) => c.id))');
  });
});

describe("find in this work — this chapter only (L39, as Chainline's CL76)", () => {
  it("looks only in the chapter at that position, names it, and refuses a chapter the work hasn't got", () => {
    const r = findInOneChapter(chapters, 2, findQuery("road")!)!;
    expect(r.hits).toEqual([
      { position: 2, chapter: "Two", paragraph: 0, count: 1 },
      { position: 2, chapter: "Two", paragraph: 2, count: 2 },
    ]);
    expect(r).toMatchObject({ found: 2, times: 3, chapter: "Two" });
    expect(findSummary("road", r)).toBe("“road” is in 2 paragraphs of Two.");
    expect(findSummary("road", findInOneChapter(chapters, 1, ["road"])!)).toBe("“road” is in 1 paragraph of One.");
    expect(findSummary("road", findInOneChapter(chapters, 2, ["road"], 1)!)).toBe("“road” is in 2 paragraphs of Two; the first 1 are below.");
    expect(findSummary("zebra", findInOneChapter(chapters, 1, ["zebra"])!)).toBe("“zebra” isn't in One.");
    for (const bad of [3, 0, 1.5, "1", null, undefined, NaN]) expect(findInOneChapter(chapters, bad, ["road"])).toBeNull();
    expect(oneChapter(chapters, 1)).toEqual([chapters[1]]);
    // the whole-work reply keeps its shape: no chapter key
    expect("chapter" in findInChapters(chapters, ["road"])).toBe(false);
  });
  it("follows the loan rules, refuses an unknown chapter, and says nothing but chapters and numbers", async () => {
    const one = await findInLoan("placeholder-work-two", "manuscript arrives", false, 3);
    expect(one.ok && one.result).toMatchObject({ found: 10, chapter: "Chapter 3" });
    expect(one.ok && one.result.hits.every((h) => h.position === 3)).toBe(true);
    expect(JSON.stringify(one)).not.toMatch(/placeholder text/i);
    expect(await findInLoan("placeholder-work-two", "manuscript arrives", false, 99)).toEqual({ ok: false, error: "No such chapter." });
    expect(await findInLoan("placeholder-work-one", "manuscript", false, 1)).toMatchObject({ ok: false, error: expect.stringContaining("isn't on loan") });
    expect(await findInLoan("placeholder-work-one", "manuscript", true, 1)).toMatchObject({ ok: true, result: { chapter: expect.any(String) } });
    const whole = await findInLoan("placeholder-work-two", "manuscript arrives", false);
    expect(whole.ok && "chapter" in whole.result).toBe(false);
  });
  it("has the box in the reading room's Find, sending the chapter open there", () => {
    const find = readFileSync("components/FindInWork.tsx", "utf8");
    expect(find).toContain("This chapter only");
    expect(find).toContain("findAction(slug, words, proof, onlyHere ? here : undefined)");
    expect(readFileSync("app/works/[slug]/read/actions.ts", "utf8")).toContain('return { ok: false, error: "No such chapter." }');
  });
});

describe("find in this work — grouped by chapter (L40, as Chainline's CL77)", () => {
  it("counts the paragraphs found in each chapter, in reading order, from every paragraph found", () => {
    const r = findInChapters(chapters, findQuery("road")!, 1);
    expect(r.byChapter).toEqual([{ position: 1, chapter: "One", paragraphs: 1 }, { position: 2, chapter: "Two", paragraphs: 2 }]);
    expect(findInChapters(chapters, ["zebra"]).byChapter).toEqual([]);
    expect(findInOneChapter(chapters, 2, ["road"])!.byChapter).toEqual([{ position: 2, chapter: "Two", paragraphs: 2 }]);
  });
  it("puts the listed hits under their chapters, keeping each hit's place in the list and the full count", () => {
    const all = findInChapters(chapters, findQuery("road")!);
    expect(groupFindHits(all)).toEqual([
      { position: 1, chapter: "One", paragraphs: 1, hits: [{ hit: all.hits[0], index: 0 }] },
      { position: 2, chapter: "Two", paragraphs: 2, hits: [{ hit: all.hits[1], index: 1 }, { hit: all.hits[2], index: 2 }] },
    ]);
    const cut = findInChapters(chapters, findQuery("road")!, 2);
    expect(groupFindHits(cut).map((g) => [g.chapter, g.paragraphs, g.hits.length])).toEqual([["One", 1, 1], ["Two", 2, 1]]);
    expect(groupFindHits({ hits: all.hits }).map((g) => g.paragraphs)).toEqual([1, 2]); // an older reply without counts
    expect(groupFindHits({ hits: [], byChapter: [] })).toEqual([]);
  });
  it("the reading room lists the groups with their counts, each line naming its chapter to screen readers", async () => {
    const open = await findInLoan("placeholder-work-two", "manuscript arrives", false);
    expect(open.ok && open.result.byChapter.map((c) => c.paragraphs)).toEqual([10, 10, 10, 10]);
    expect(JSON.stringify(open)).not.toMatch(/placeholder text/i);
    const find = readFileSync("components/FindInWork.tsx", "utf8");
    expect(find).toContain("groupFindHits({ hits, byChapter })");
    expect(find).toContain('<span className="sr-only">{h.chapter} · </span>');
    expect(find).toContain("aria-labelledby={`find-group-${g.position}`}");
  });
});

describe("find in this work — step through one chapter (L42, as Chainline's CL79)", () => {
  it("offers the button on a chapter with more than one place, and runs over that chapter's places from its first, with no new search", () => {
    const find = readFileSync("components/FindInWork.tsx", "utf8");
    expect(find).toContain("{g.hits.length > 1 && (");
    expect(find).toContain("stepChapter(g.hits.map((x) => x.hit))");
    expect(find).toContain("makeFindRun(slug, asked, list, 0)");
    expect(find).toContain("router.push(`${base}?ch=${first.position}&para=${first.paragraph}`)");
    const body = find.slice(find.indexOf("const stepChapter"), find.indexOf("const search ="));
    expect(body).not.toContain("findAction");
    expect(body).toContain("window.sessionStorage.setItem(FIND_RUN_KEY");
  });
});
