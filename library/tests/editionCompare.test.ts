import { describe, expect, it } from "vitest";
import { changedWords, compareEditions, editionFromZip, editionRowLine, editionSummary, freeLine } from "@/lib/editionCompare";
import { manuscriptMarkdown, type ExportWork } from "@/lib/manuscriptExport";
import { chainlineEntries } from "@/lib/chainlineCard";
import { zipStored } from "@/lib/zip";

const para = (c: number, n: number) => Array.from({ length: n }, (_, p) => `Placeholder paragraph ${p + 1} of chapter ${c}, standing in for the manuscript.`).join("\n\n");
const work = (chs: { title: string; body: string }[]): ExportWork => ({
  title: "Placeholder Work", slug: "placeholder-work", author: "Itumeleng Ntseng",
  chapters: chs.map((c, i) => ({ position: i + 1, title: c.title, body: c.body, archived: false })),
});
const md = (chs: { title: string; body: string }[]) => manuscriptMarkdown(work(chs), "shelved", new Date("2026-12-25T00:00:00Z"));
const base = [1, 2, 3].map((c) => ({ title: `Placeholder chapter ${c}`, body: para(c, 10) }));

describe("L48: compare with the edition sent last time", () => {
  it("says the same edition changes nothing, and the free chapter is unchanged", () => {
    const c = compareEditions(md(base), md(base));
    expect(c.rows.every((r) => r.kinds.join() === "same")).toBe(true);
    expect(editionSummary(c)).toMatch(/same, word for word/);
    expect(freeLine(c, 1)).toBe("What readers get free (chapter one) is unchanged.");
  });

  it("lists new, gone, renamed and reworded chapters with word counts, and no chapter text", () => {
    const now = [
      { title: "Placeholder chapter one", body: base[0].body },
      { title: base[2].title, body: base[2].body.replace("Placeholder paragraph 3 of chapter 3,", "Placeholder paragraph three, reworded, of chapter 3,") },
      { title: "Placeholder chapter 4", body: "Placeholder words for a new chapter." },
    ];
    const c = compareEditions(md(base), md(now));
    const lines = c.rows.filter((r) => r.kinds.join() !== "same").map(editionRowLine);
    expect(lines).toContain("Chapter 1 “Placeholder chapter one”: renamed from “Placeholder chapter 1”.");
    expect(lines).toContain("Chapter 2 “Placeholder chapter 3”: reworded: 110 words → 111, about 2 words changed; was chapter 3.");
    expect(lines).toContain("Chapter 3 “Placeholder chapter 4” is new (6 words).");
    expect(lines).toContain("Chapter 2 “Placeholder chapter 2” is gone (it had 110 words).");
    expect(c.counts).toMatchObject({ new: 1, gone: 1, renamed: 1, reworded: 1 });
    expect(editionSummary(c)).toMatch(/Since then: 1 new, 1 gone, 1 renamed, 1 reworded\./);
    expect(lines.join(" ")).not.toMatch(/standing in for/);
    expect(freeLine(c, 1)).toBe("What readers get free (chapter one) changes: chapter 1.");
  });

  it("says when chapters swap places", () => {
    const c = compareEditions(md(base), md([base[1], base[0], base[2]]), 2);
    const lines = c.rows.filter((r) => r.kinds.join() !== "same").map(editionRowLine);
    expect(lines).toHaveLength(2);
    expect(lines.some((l) => /moved from chapter/.test(l))).toBe(true);
    expect(freeLine(c, 2)).toMatch(/changes: chapters 1, 2/);
  });

  it("counts changed words roughly but fairly", () => {
    expect(changedWords("a b c d".split(" "), "a b c d".split(" "))).toBe(0);
    expect(changedWords("a b c d".split(" "), "a x c d".split(" "))).toBe(1);
    expect(changedWords("a b c d".split(" "), "a b c d e f".split(" "))).toBe(2);
  });

  it("reads the edition out of a Send to Chainline zip", () => {
    const w = { ...work(base), series: null, description: "" };
    const zip = zipStored(chainlineEntries(w, { colour: "#121212", subtitle: "", blurb: "", freeChapters: 1 }, new Date()), new Date());
    const text = editionFromZip(zip);
    expect(text).not.toBeNull();
    expect(compareEditions(text!, md(base)).rows.every((r) => r.kinds.join() === "same")).toBe(true);
    expect(editionFromZip(new TextEncoder().encode("not a zip"))).toBeNull();
  });
});
