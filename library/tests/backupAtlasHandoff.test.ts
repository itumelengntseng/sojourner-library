import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ATLAS_HANDOFF_KEY, backupAtlasText, readAtlasHandoff } from "@/lib/backupCheck";
import { checkAtlas } from "@/lib/atlas";
import { zipStored } from "@/lib/zip";
import { LINEAGE } from "@/content/lineage";
import { TIMELINE } from "@/content/timeline";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/writersRoom", () => ({ ownerClient: async () => ({ supabase: null, reason: "preview" }) }));

const when = new Date("2026-12-25T10:00:00Z");
async function previewZip() {
  const { backupEntries } = await import("@/lib/backupServer");
  return zipStored((await backupEntries({ supabase: null, reason: "preview" } as never, when))!, when);
}

describe("L54: a backup's family wall or timeline, into the atlas editor", () => {
  it("gives back the backup's family wall and timeline as the editor reads them, and they check out", async () => {
    const z = await previewZip();
    const lin = backupAtlasText(z, "lineage")!, tl = backupAtlasText(z, "timeline")!;
    expect(JSON.parse(lin)).toEqual(JSON.parse(JSON.stringify(LINEAGE)));
    expect(JSON.parse(tl)).toEqual(JSON.parse(JSON.stringify(TIMELINE)));
    expect(checkAtlas("lineage", lin).ok).toBe(true);
    expect(checkAtlas("timeline", tl).ok).toBe(true);
    const broken = z.slice(); broken[400] ^= 0x5a;
    expect(backupAtlasText(broken, "lineage")).toBeNull();
    expect(backupAtlasText(zipStored([{ name: "README.txt", data: "x" }], when), "lineage")).toBeNull();
  });

  it("gives a file that isn't JSON as it is, so the editor can say why", () => {
    const z = zipStored([{ name: "atlas/lineage.json", data: "{ not json" }], when);
    expect(backupAtlasText(z, "lineage")).toBe("{ not json");
    expect(checkAtlas("lineage", "{ not json").ok).toBe(false);
  });

  it("reads a hand-over only for its own editor, and nothing damaged", () => {
    const good = JSON.stringify({ kind: "timeline", text: "{}", exported: "2026-12-25T10:00:00.000Z" });
    expect(readAtlasHandoff(good, "timeline")).toEqual({ kind: "timeline", text: "{}", exported: "2026-12-25T10:00:00.000Z" });
    expect(readAtlasHandoff(good, "lineage")).toBeNull();
    expect(readAtlasHandoff("{ junk", "timeline")).toBeNull();
    expect(readAtlasHandoff(null, "timeline")).toBeNull();
    expect(readAtlasHandoff(JSON.stringify({ kind: "timeline", text: 5 }), "timeline")).toBeNull();
  });

  it("keeps the hand-over in this tab only, taken once, and saves nothing by itself", () => {
    const ed = readFileSync("components/AtlasEditor.tsx", "utf8"), bk = readFileSync("components/BackupEverything.tsx", "utf8");
    expect(ed).toContain("sessionStorage.getItem(ATLAS_HANDOFF_KEY)");
    expect(ed).toContain("sessionStorage.removeItem(ATLAS_HANDOFF_KEY)");
    expect(bk).toContain("sessionStorage.setItem(ATLAS_HANDOFF_KEY");
    expect(ed + bk).not.toMatch(/localStorage\.setItem\(ATLAS_HANDOFF_KEY/);
    expect(ATLAS_HANDOFF_KEY).toBe("soj:atlas-from-backup");
    // the hand-over only fills the editor's text; saving stays the form's own submit
    expect(ed.match(/saveAtlasAction/g)?.length).toBe(2);
  });
});
