import { describe, expect, it, vi } from "vitest";
import { backupExtrasLine, backupHeadline, backupManuscript, backupWorkLine, checkBackup, compareWithShelves, IMPORT_EVENT, readStoredZip, shelfDiffHeadline, shelfDiffLine } from "@/lib/backupCheck";
import { zipStored } from "@/lib/zip";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/writersRoom", () => ({ ownerClient: async () => ({ supabase: null, reason: "preview" }) }));

const when = new Date("2026-12-25T10:00:00Z");
async function previewZip() {
  const { backupEntries } = await import("@/lib/backupServer");
  return zipStored((await backupEntries({ supabase: null, reason: "preview" } as never, when))!, when);
}

describe("L49: check a Library backup in the browser", () => {
  it("reads the preview backup back whole: works, chapters, words, and the settings files", async () => {
    const r = checkBackup(await previewZip());
    expect(r.ok).toBe(true);
    expect(r.works).toHaveLength(3);
    expect(r.works.every((w) => w.chapters > 0 && w.words > 0 && w.placeholder && !w.problems.length)).toBe(true);
    expect(r.exported).toBe("2026-12-25T10:00:00.000Z");
    expect(backupHeadline(r)).toMatch(/^This backup made 2026-12-25 reads back whole: 3 works, [\d,]+ chapters, [\d,]+ words\. Every manuscript would shelve again\.$/);
    expect(backupExtrasLine(r)).toBe("Also in it, and readable: the works list, the halls, the pitch kits, the family wall, the timeline.");
    expect(backupWorkLine(r.works[0])).toMatch(/^.+: \d+ chapters, [\d,]+ words \(placeholder\)\.$/);
  });

  it("refuses a damaged, cut-short or foreign zip plainly", async () => {
    const z = await previewZip();
    const flipped = z.slice(); flipped[400] ^= 0x5a;
    expect(checkBackup(flipped).error).toMatch(/damaged .* doesn't read back whole/);
    expect(checkBackup(z.slice(0, z.length >> 1)).error).toMatch(/cut short/);
    expect(checkBackup(new TextEncoder().encode("not a zip at all")).error).toBe("This isn't a zip file.");
    const other = zipStored([{ name: "notes.txt", data: "placeholder" }], when);
    expect(checkBackup(other).error).toMatch(/isn't a Library backup/);
    expect(checkBackup(z).ok).toBe(true);
  });

  it("names a manuscript that wouldn't shelve again, and a settings file that doesn't read", () => {
    const z = zipStored([
      { name: "README.txt", data: "The Sojourner Library — backup\nAll works by Itumeleng Ntseng. Exported 2026-12-25T10:00:00.000Z.\n" },
      { name: "manuscripts/placeholder-good.md", data: "# Placeholder Good\n\n## Chapter 1\n\nPlaceholder words.\n" },
      { name: "manuscripts/placeholder-bad.md", data: "Placeholder words with no headings at all.\n" },
      { name: "library/works.json", data: "[]" }, { name: "library/halls.json", data: "{not json" },
      { name: "library/pitch-kits.json", data: "[]" }, { name: "atlas/lineage.json", data: "{}" },
    ], when);
    const r = checkBackup(z);
    expect(r.ok).toBe(false);
    const bad = r.works.find((w) => w.file.endsWith("placeholder-bad.md"))!;
    expect(backupWorkLine(bad)).toMatch(/has no title line; No chapter headings found/);
    expect(backupExtrasLine(r)).toBe("Not usable: the halls (unreadable), the timeline (missing).");
    expect(backupHeadline(r)).toMatch(/not all of it would restore: 2 works/);
    expect(JSON.stringify(r)).not.toMatch(/Placeholder words/);
  });

  it("lists every file of a stored zip", async () => {
    const z = readStoredZip(await previewZip());
    expect("files" in z && z.files.some((f) => f.name === "README.txt")).toBe(true);
  });
});

describe("L50: a backup against the shelves as they stand", () => {
  const z = () => zipStored([
    { name: "README.txt", data: "The Sojourner Library — backup\nAll works by Itumeleng Ntseng. Exported 2026-12-25T10:00:00.000Z.\n" },
    { name: "manuscripts/placeholder-one.md", data: "# Placeholder One\n\n## Chapter 1\n\nPlaceholder words here.\n\n## Chapter 2\n\nMore placeholder words.\n" },
    { name: "manuscripts/placeholder-two.md", data: "# Placeholder Two\n\n## Chapter 1\n\nPlaceholder words.\n" },
    { name: "manuscripts/placeholder-old.md", data: "# Placeholder Old\n\n## Chapter 1\n\nPlaceholder.\n" },
  ], when);
  const ch = (position: number, title: string, words: number, archived = false) => ({ position, title, words, archived });

  it("matches the shelves exactly when nothing has changed", async () => {
    const r = checkBackup(await previewZip());
    const { getWorks } = await import("@/lib/catalogue");
    const { countWords } = await import("@/lib/engine/readingTime");
    const shelf = Object.fromEntries(getWorks().map((w) => [w.slug, { title: w.title, setAside: false, placeholder: true,
      chapters: w.chapters.map((c) => ch(c.position, c.title, c.words ?? countWords(c.body))) }]));
    const d = compareWithShelves(r, shelf);
    expect(d.upToDate).toBe(true);
    expect(d.same).toBe(3);
    expect(shelfDiffHeadline(d)).toBe("Against the shelves as they stand: every work matches this backup (3 works). No need to back up again.");
  });

  it("names works changed since, works not in the backup and works no longer shelved, with counts then and now", () => {
    const r = checkBackup(z());
    const d = compareWithShelves(r, {
      "placeholder-one": { title: "Placeholder One", setAside: false, chapters: [ch(1, "Chapter 1", 3), ch(2, "Chapter 2", 3), ch(3, "Chapter 3", 4)] },
      "placeholder-two": { title: "Placeholder Two", setAside: true, chapters: [ch(1, "Chapter 1", 2), ch(2, "Old chapter", 50, true)] },
      "placeholder-new": { title: "Placeholder New", setAside: false, chapters: [ch(1, "Chapter 1", 7)] },
    });
    expect(d).toMatchObject({ changed: 1, missing: 1, same: 1, gone: 1, upToDate: false });
    expect(d.rows.map((x) => x.state)).toEqual(["changed", "missing", "gone", "same"]);
    expect(shelfDiffHeadline(d)).toBe("Against the shelves as they stand: 1 changed since, 1 not in it, 1 unchanged, 1 no longer on the shelves. Back up again to keep the newer words.");
    expect(d.rows.map(shelfDiffLine)).toEqual([
      "Placeholder One: changed since: then 2 chapters, 6 words; now 3 chapters, 10 words.",
      "Placeholder New: not in this backup; on the shelves now with 1 chapter, 7 words.",
      "Placeholder Old: in this backup (1 chapter, 1 word) but no longer on the shelves.",
      "Placeholder Two (set aside): unchanged, 1 chapter, 2 words.",
    ]);
    expect(JSON.stringify(d)).not.toMatch(/Placeholder words/);
  });

  it("sees a renamed or reworded chapter even when the totals match", () => {
    const r = checkBackup(z());
    const base = { "placeholder-two": { title: "Placeholder Two", setAside: false, chapters: [ch(1, "Chapter 1", 2)] } };
    expect(compareWithShelves(r, base).rows.find((x) => x.slug === "placeholder-two")!.state).toBe("same");
    const renamed = { "placeholder-two": { title: "Placeholder Two", setAside: false, chapters: [ch(1, "Chapter One", 2)] } };
    expect(compareWithShelves(r, renamed).rows[0].state).toBe("changed");
    const reworded = { "placeholder-one": { title: "Placeholder One", setAside: false, chapters: [ch(1, "Chapter 1", 4), ch(2, "Chapter 2", 2)] } };
    expect(compareWithShelves(r, reworded).rows[0].state).toBe("changed");
  });
});

describe("L51: one work's manuscript from a backup, for the import form", () => {
  it("gives back exactly the manuscript stored in the backup, and nothing for anything else", async () => {
    const z = await previewZip();
    const r = checkBackup(z);
    const md = backupManuscript(z, r.works[0].file)!;
    expect(md).toMatch(/^---\n/);
    const { parseManuscript } = await import("@/lib/manuscript");
    const p = parseManuscript(md);
    expect(p.title).toBe(r.works[0].title);
    expect(p.chapters.length).toBe(r.works[0].chapters);
    expect(p.words).toBe(r.works[0].words);
    expect(backupManuscript(z, "manuscripts/not-in-it.md")).toBeNull();
    expect(backupManuscript(z, "README.txt")).toBeNull();
    expect(backupManuscript(z, "library/works.json")).toBeNull();
    const flipped = z.slice(); flipped[400] ^= 0x5a;
    expect(backupManuscript(flipped, r.works[0].file)).toBeNull();
    expect(IMPORT_EVENT).toBe("soj:import-manuscript");
  });
});
