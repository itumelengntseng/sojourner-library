import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { backupKit, KIT_HANDOFF_KEY, kitChecks, kitFromBackupRow, readKitHandoff } from "@/lib/backupCheck";
import { kitsToRestore, partsDigest } from "@/lib/backupParts";
import { kitToRow, type PitchKit } from "@/lib/pitch";
import { zipStored } from "@/lib/zip";
import { PITCHES } from "@/content/pitches";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/writersRoom", () => ({ ownerClient: async () => ({ supabase: null, reason: "preview" }) }));

const when = new Date("2026-12-25T10:00:00Z");
async function previewZip() {
  const { backupEntries } = await import("@/lib/backupServer");
  return zipStored((await backupEntries({ supabase: null, reason: "preview" } as never, when))!, when);
}
const kit = (over: Partial<PitchKit> = {}): PitchKit => ({ ...PITCHES[0], ...over });

describe("L55: a backup's pitch kit, into its work's kit editor", () => {
  it("gives back a preview backup's kit equal to the file kit, and it passes the editor's checks", async () => {
    const z = await previewZip();
    const k = backupKit(z, "placeholder-work-two")!;
    expect(k).toEqual(PITCHES[1]);
    expect(kitChecks(k)).toEqual({ errors: [], missing: [] });
    expect(backupKit(z, "not-a-work")).toBeNull();
    expect(backupKit(z, "../x")).toBeNull();
    const broken = z.slice(); broken[400] ^= 0x5a;
    expect(backupKit(broken, "placeholder-work-two")).toBeNull();
  });

  it("reads a library backup's rows too, keeping the own-words mark as it was", () => {
    const row = kitToRow(kit({ slug: "w-one", isPlaceholder: false, logline: "L" }));
    const z = zipStored([{ name: "library/pitch-kits.json", data: JSON.stringify([kitToRow(kit({ slug: "other" })), row]) }], when);
    const k = backupKit(z, "w-one")!;
    expect(k.slug).toBe("w-one");
    expect(k.isPlaceholder).toBe(false);
    expect(k.logline).toBe("L");
    expect(backupKit(zipStored([{ name: "library/pitch-kits.json", data: "{ nope" }], when), "w-one")).toBeNull();
    expect(kitFromBackupRow({ work_slug: "w-one", logline: 5 }, "w-one")).toBeNull();
    expect(kitFromBackupRow({ work_slug: "w-one", themes: "not a list" }, "w-one")).toBeNull();
  });

  it("runs the editor's own checks: over-long fields and too many items stop a save; missing fields are named", () => {
    const c = kitChecks(kit({ logline: "x".repeat(700), themes: Array.from({ length: 13 }, (_, i) => `t${i}`), sample: "" }));
    expect(c.errors.some((e) => e.includes("logline is 700 characters"))).toBe(true);
    expect(c.errors.some((e) => e.includes("Keep themes to 12"))).toBe(true);
    expect(c.missing).toEqual(["sample excerpt"]);
  });

  it("lists the backup's kits changed since or not in use, by address and title only", () => {
    const titles = { "placeholder-work-one": "One", "placeholder-work-two": "Two", "placeholder-work-three": "Three" };
    const then = partsDigest([], PITCHES, titles);
    const now = partsDigest([], [kit({ slug: "placeholder-work-one", logline: "Changed" }), PITCHES[1]], titles);
    expect(kitsToRestore(then, now)).toEqual([
      { slug: "placeholder-work-one", title: "One", state: "changed" },
      { slug: "placeholder-work-three", title: "Three", state: "not in use" },
    ]);
    expect(kitsToRestore(then, then)).toEqual([]);
    expect(kitsToRestore({}, now)).toEqual([]);
  });

  it("reads a hand-over only for its own work, and nothing damaged", () => {
    const good = JSON.stringify({ slug: "placeholder-work-one", kit: PITCHES[0], exported: "2026-12-25T10:00:00.000Z" });
    expect(readKitHandoff(good, "placeholder-work-one")).toEqual({ slug: "placeholder-work-one", kit: PITCHES[0], exported: "2026-12-25T10:00:00.000Z" });
    expect(readKitHandoff(good, "placeholder-work-two")).toBeNull();
    expect(readKitHandoff(JSON.stringify({ slug: "placeholder-work-one", kit: { ...PITCHES[0], slug: "placeholder-work-two" } }), "placeholder-work-one")).toBeNull();
    expect(readKitHandoff("{ nope", "placeholder-work-one")).toBeNull();
    expect(readKitHandoff(null, "placeholder-work-one")).toBeNull();
  });

  it("hands over through this tab's session store only, taken once; saving stays the form's own", () => {
    const form = readFileSync("components/PitchKitForm.tsx", "utf8");
    const check = readFileSync("components/BackupEverything.tsx", "utf8");
    expect(KIT_HANDOFF_KEY).toBe("soj:kit-from-backup");
    expect(check).toContain("sessionStorage.setItem(KIT_HANDOFF_KEY");
    expect(check).not.toMatch(/localStorage[^\n]*KIT_HANDOFF_KEY/);
    expect(check).toContain("window.location.assign(`/pitch-room/${slug}/edit`)");
    expect(form).toContain("sessionStorage.removeItem(KIT_HANDOFF_KEY)");
    expect(form).toContain("action={action}");
    expect(form).not.toMatch(/saveKitAction\([^_]/);
  });
});
