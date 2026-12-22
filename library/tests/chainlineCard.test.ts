import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cardOptions, chainlineCard, chainlineEntries, chainlineFilename, DEFAULT_COLOUR, type CardWork } from "@/lib/chainlineCard";
import { zipStored } from "@/lib/zip";

const AT = new Date("2026-12-22T09:00:00Z");
const work: CardWork = {
  title: "Placeholder Work", slug: "placeholder-work", author: "Itumeleng Ntseng", series: null,
  description: "Placeholder description from the Writer's Room.", isPlaceholder: true,
  chapters: [
    { position: 1, title: "Placeholder one", body: "First placeholder paragraph.", archived: false },
    { position: 2, title: "Placeholder two", body: "Second placeholder paragraph.", archived: false },
    { position: 3, title: "Placeholder set aside", body: "Kept, not sent.", archived: true },
  ],
};
const q = (o: Record<string, string>) => new URLSearchParams(o);

describe("Send to Chainline (L1)", () => {
  it("takes the form's colour, subtitle, blurb and free chapters, each checked", () => {
    expect(cardOptions(q({ colour: "#C8102E", subtitle: " Book  One ", blurb: "A line.", free: "2" }), work))
      .toEqual({ colour: "#c8102e", subtitle: "Book One", blurb: "A line.", freeChapters: 2 });
  });
  it("falls back safely: bad colour, free chapters out of range, no blurb field uses the description", () => {
    const o = cardOptions(q({ colour: "red;}", free: "99" }), work);
    expect(o.colour).toBe(DEFAULT_COLOUR);
    expect(o.freeChapters).toBe(2); // only two chapters are on the shelves
    expect(o.blurb).toBe(work.description);
    expect(cardOptions(q({ free: "0" }), work).freeChapters).toBe(1);
    expect(cardOptions(q({ blurb: "" }), work).blurb).toBe("");
    expect(cardOptions(q({ subtitle: "x".repeat(500) }), work).subtitle.length).toBe(120);
  });
  it("keeps the author's name on the card, never blank", () => {
    expect(chainlineCard({ ...work, author: "" }, cardOptions(q({}), work), AT).author).toBe("Itumeleng Ntseng");
    const c = chainlineCard(work, cardOptions(q({ blurb: "" }), work), AT);
    expect(c.blurb_status).toBe("yours to write");
    expect(c.placeholder).toBe(true);
  });
  it("puts the edition and book.json in the zip; set-aside chapters stay home", () => {
    const [md, card] = chainlineEntries(work, cardOptions(q({}), work), AT);
    expect(md.name).toBe("placeholder-work-2026-12-22.md");
    expect(String(md.data)).toContain("## Placeholder two");
    expect(String(md.data)).not.toContain("Placeholder set aside");
    expect(card.name).toBe("book.json");
    expect(chainlineFilename('a"b/c', AT)).toBe("abc-for-chainline-2026-12-22.zip");
  });
  it("Chainline's import takes the zip in one step (when python3 is available)", () => {
    let py = true;
    try { execFileSync("python3", ["--version"]); } catch { py = false; }
    const importer = resolve(__dirname, "../../chainline/lab/import_books.py");
    if (!py || !existsSync(importer)) return;
    const dir = mkdtempSync(join(tmpdir(), "send-"));
    const file = join(dir, "placeholder-work-for-chainline.zip");
    writeFileSync(file, zipStored(chainlineEntries(work, cardOptions(q({ colour: "#2a5db0", subtitle: "Placeholder subtitle", free: "2" }), work), AT), AT));
    execFileSync("python3", ["-I", importer, "edition", file, join(dir, "books")]);
    const book = JSON.parse(readFileSync(join(dir, "books", "placeholder-work", "book.json"), "utf-8"));
    expect(book).toMatchObject({ title: "Placeholder Work", author: "Itumeleng Ntseng", colour: "#2a5db0", subtitle: "Placeholder subtitle",
      blurb: work.description, free_chapters: 2, chapter_count: 2 });
    expect(book.free_pages).toBeGreaterThanOrEqual(2);
    expect(existsSync(join(dir, "books", "placeholder-work", "ch02.md"))).toBe(true);
    expect(existsSync(join(dir, "books", "placeholder-work", "ch03.md"))).toBe(false);
  });
  it("is owner-only and read-only (route source)", () => {
    const src = readFileSync(resolve(__dirname, "../app/writers-room/chainline/[slug]/route.ts"), "utf-8");
    expect(src).toContain("ownerClient()");
    expect(src).toMatch(/Only the Keeper/);
    expect(src).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });
});
