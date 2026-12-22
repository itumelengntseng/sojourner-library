import { describe, it, expect } from "vitest";
import { countWords, stripMarkdown } from "./words";
import { parseManuscript, splitChapters, ManuscriptFormatError } from "./parse";
import { groupWorks } from "./catalog";
import { summarize } from "./parse";

describe("countWords", () => {
  it("counts plain words", () => expect(countWords("one two  three\nfour")).toBe(4));
  it("strips markdown syntax", () => {
    expect(countWords("**bold** _it_ [link text](http://x.y/z) ![img](a.png)")).toBe(4);
    expect(countWords("## A heading\n> quoted line")).toBe(4);
  });
  it("keeps apostrophes and hyphens inside words", () => {
    expect(countWords("don’t can't well-known — dash")).toBe(4);
  });
  it("counts unicode letters and numbers", () => {
    expect(countWords("Basotho ho lekana 1924 Thabana Ntlenyana é")).toBe(7);
  });
  it("ignores html comments and code fences", () => {
    expect(countWords("a <!-- hidden words --> b\n```\ncode here\n```")).toBe(2);
  });
  it("stripMarkdown leaves link text", () => expect(stripMarkdown("[x](y)")).toBe("x"));
});

describe("splitChapters", () => {
  it("splits on ## and records offsets", () => {
    const ch = splitChapters("## One\n\nalpha beta\n\ngamma\n\n## Two\n\n* * *\n\n> delta epsilon");
    expect(ch.map((c) => c.title)).toEqual(["One", "Two"]);
    expect(ch[0].wordCount).toBe(3);
    expect(ch[0].blocks[1]).toMatchObject({ kind: "p", wordStart: 2, wordCount: 1 });
    expect(ch[1].blocks[0]).toEqual({ kind: "break" });
    expect(ch[1].blocks[1]).toMatchObject({ kind: "quote", text: "delta epsilon", wordStart: 0 });
  });
  it("keeps a non-empty preamble as an opening chapter", () => {
    const ch = splitChapters("before words\n\n## One\n\nx");
    expect(ch[0]).toMatchObject({ title: "Opening", wordCount: 2, index: 0 });
    expect(ch[1].index).toBe(1);
  });
});

const doc = (fm: string, body = "## C1\n\nhello world") => `---\n${fm}\n---\n\n${body}`;

describe("parseManuscript", () => {
  it("parses frontmatter and totals", () => {
    const m = parseManuscript(doc("title: T\nwork: w-1\ncategory: sojourner\ncanon_version: composite\norder: 2"));
    expect(m.key).toBe("w-1@composite");
    expect(m.meta).toMatchObject({ order: 2, visibility: "all", status: "draft" });
    expect(m.wordCount).toBe(2);
  });
  it("defaults drafts to owner visibility", () => {
    expect(parseManuscript(doc("title: T\nwork: d\ncategory: drafts")).meta.visibility).toBe("owner");
  });
  it("rejects bad frontmatter", () => {
    expect(() => parseManuscript(doc("work: w\ncategory: sojourner"))).toThrow(ManuscriptFormatError);
    expect(() => parseManuscript(doc("title: T\nwork: W X\ncategory: sojourner"))).toThrow(/work/);
    expect(() => parseManuscript(doc("title: T\nwork: w\ncategory: poetry"))).toThrow(/category/);
    expect(() => parseManuscript(doc("title: T\nwork: w\ncategory: atlas\ncanon_version: alt"))).toThrow(/canon/);
  });
});

describe("groupWorks", () => {
  it("groups canon versions under one work and orders halls", () => {
    const a = summarize(parseManuscript(doc("title: B1\nwork: s1\ncategory: sojourner\ncanon_version: composite")));
    const b = summarize(parseManuscript(doc("title: B1\nwork: s1\ncategory: sojourner\ncanon_version: historical")));
    const q = summarize(parseManuscript(doc("title: Q\nwork: q\ncategory: queenpin")));
    const works = groupWorks([q, a, b]);
    expect(works.map((w) => w.slug)).toEqual(["s1", "q"]);
    expect(works[0].versions.map((v) => v.meta.canon_version)).toEqual(["historical", "composite"]);
  });
});
