import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// L43: the Writer's Room's "Find across your works" says how many times the words stand in each chapter.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => null }));

import { findQuery, findSentences, roomFindChapterLine, roomFindChapters, roomFindCsv } from "@/lib/engine/find";
import { findAcrossWorks } from "@/lib/roomFind";

const works = [
  { slug: "b", title: "Work B", chapters: [{ position: 1, title: "One", body: "The road.\n\nA road, and a road again!" }] },
  { slug: "c", title: "Work C", chapters: [{ position: 1, title: "One", body: "Nothing here." }] },
  { slug: "a", title: "Work A", chapters: [{ position: 2, title: "Two", body: "He said: \u201cThe Road\u2019s end.\u201d" }, { position: 3, title: "Three", body: "Quiet." }, { position: 1, title: "One", body: "No roads." }] },
];

describe("L43 how many times in each chapter", () => {
  it("counts each chapter with a hit, in shelf then reading order, from the full count rather than the lines shown", () => {
    const r = findSentences(works, findQuery("road")!, 1);
    expect(r.lines).toHaveLength(1);
    expect(r.perChapter).toEqual([
      { slug: "b", position: 1, chapter: "One", found: 3 },
      { slug: "a", position: 1, chapter: "One", found: 1 },
      { slug: "a", position: 2, chapter: "Two", found: 1 },
    ]);
    expect(r.perChapter!.reduce((n, c) => n + c.found, 0)).toBe(r.found);
    const g = roomFindChapters(r);
    expect(g.map((w) => w.title)).toEqual(["Work B", "Work A"]);
    expect(roomFindChapterLine(g[1].chapters)).toBe("One · 1, Two · 1");
  });
  it("each work's chapters add up to that work's count; none for no hits", () => {
    const r = findSentences(works, findQuery("road")!);
    for (const w of roomFindChapters(r)) expect(w.chapters.reduce((n, c) => n + c.found, 0)).toBe(r.perWork!.find((x) => x.slug === w.slug)!.found);
    expect(roomFindChapters(findSentences(works, ["zebra"]))).toEqual([]);
  });
  it("shows the chosen work's chapters, and hides when one chapter was looked in", async () => {
    const one = await findAcrossWorks("manuscript arrives", "placeholder-work-one");
    expect(one.ok).toBe(true);
    if (!one.ok) return;
    const g = roomFindChapters(one.result);
    expect(g).toHaveLength(1);
    expect(g[0].title).toBe("Placeholder Work One");
    expect(g[0].chapters.reduce((n, c) => n + c.found, 0)).toBe(one.result.found);
    const ch = await findAcrossWorks("manuscript arrives", "placeholder-work-one", 2);
    expect(ch.ok && roomFindChapters(ch.result)).toEqual([]);
  });
  it("the download is unchanged: no chapter counts in it", () => {
    const r = findSentences(works, findQuery("road")!);
    const csv = roomFindCsv("road", r);
    expect(csv).not.toContain("One · ");
    expect(csv.trimEnd().split("\r\n").at(-1)).toBe("Work B 3 · Work A 2");
  });
  it("the Writer's Room lists them under the count, chapter titles and numbers only", () => {
    const src = readFileSync("components/FindAcrossWorks.tsx", "utf8");
    expect(src).toContain("data-room-find-per-chapter");
    expect(src).toContain("roomFindChapters(found.result)");
  });
});

describe("L44 a chapter count searches again in just that work and chapter", () => {
  it("each count matches the search in that work and chapter alone, which names it", async () => {
    const all = await findAcrossWorks("manuscript arrives");
    expect(all.ok).toBe(true);
    if (!all.ok) return;
    const groups = roomFindChapters(all.result);
    expect(groups.length).toBeGreaterThan(1);
    for (const w of groups) {
      const c = w.chapters[w.chapters.length - 1];
      const again = await findAcrossWorks("manuscript arrives", w.slug, c.position);
      expect(again.ok && again.result.found).toBe(c.found);
      expect(again.ok && again.result.work).toBe(w.title);
      expect(again.ok && again.result.chapter).toBe(c.chapter);
      expect(again.ok && again.result.lines.every((l) => l.slug === w.slug && l.position === c.position)).toBe(true);
    }
  });
  it("the Writer's Room makes each count a button that sets both pickers and searches the same words again", () => {
    const src = readFileSync("components/FindAcrossWorks.tsx", "utf8");
    expect(src).toContain("data-room-find-go");
    expect(src).toMatch(/setWork\(slug\); setChapter\(String\(position\)\)/);
    expect(src).toMatch(/const q = found\.query/);
    expect(src).toMatch(/aria-label=\{`\$\{c\.chapter\} · \$\{c\.found\}: find in/);
  });
});
