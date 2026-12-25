import { describe, expect, it, vi } from "vitest";
import { backupExtrasLine, backupHeadline, backupWorkLine, checkBackup, readStoredZip } from "@/lib/backupCheck";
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
