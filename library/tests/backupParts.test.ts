import { describe, expect, it, vi } from "vitest";
import { backupPartsDigest, compareParts, partsDigest, partsHeadline, partsLine } from "@/lib/backupParts";
import { checkBackup } from "@/lib/backupCheck";
import { zipStored } from "@/lib/zip";
import { HALLS, getWorks } from "@/lib/catalogue";
import { PITCHES } from "@/content/pitches";
import { kitToRow } from "@/lib/pitch";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/writersRoom", () => ({ ownerClient: async () => ({ supabase: null, reason: "preview" }) }));

const when = new Date("2026-12-25T10:00:00Z");
async function previewZip() {
  const { backupEntries } = await import("@/lib/backupServer");
  return zipStored((await backupEntries({ supabase: null, reason: "preview" } as never, when))!, when);
}
const titles = Object.fromEntries(getWorks().map((w) => [w.slug, w.title]));
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("L53: a backup's halls and pitch kits against those in use", () => {
  it("matches the halls and kits in use exactly when nothing has changed, and carries no kit words", async () => {
    const r = checkBackup(await previewZip());
    expect(r.parts?.halls).toHaveLength(HALLS.length);
    expect(r.parts?.kits).toHaveLength(PITCHES.length);
    const now = partsDigest([...HALLS], PITCHES, titles);
    const d = compareParts(r.parts!, now);
    expect(d.same).toBe(true);
    expect(d.rows.map(partsLine).filter(Boolean)).toEqual([]);
    expect(partsHeadline(d)).toBe(`The halls and pitch kits match those in use (${HALLS.length} hall, ${PITCHES.length} pitch kits).`);
    const sent = JSON.stringify(now) + JSON.stringify(r.parts);
    for (const k of PITCHES) { expect(sent).not.toContain(k.logline); expect(sent).not.toContain(k.synopsis); }
    expect(sent).not.toContain(HALLS[0].note);
    expect(r.parts!.kits!.map((k) => k.name)).toEqual(PITCHES.map((k) => titles[k.slug]));
  });

  it("names halls added, gone or renamed, and which works' kits changed, aren't in the backup or are only in it", () => {
    const backup = backupPartsDigest(JSON.stringify([{ id: "main", name: "The Main Hall", note: "", position: 0 }, { id: "east", name: "East Hall", note: "", position: 1 }]),
      JSON.stringify([...PITCHES.slice(0, 2).map(kitToRow), { ...kitToRow(PITCHES[0]), work_slug: "old-work" }]), { ...titles, "old-work": "An Old Work" });
    const kits = clone(PITCHES);
    kits[1].logline = "A placeholder logline changed for the test.";
    const now = partsDigest([{ id: "main", name: "The Great Hall", note: "" }, { id: "west", name: "West Hall", note: "" }], kits, titles);
    const d = compareParts(backup, now);
    expect(d.same).toBe(false);
    const [h, k] = d.rows;
    expect(partsLine(h)).toBe("The halls: then 2 halls, now 2 halls · added West Hall · gone East Hall · renamed The Main Hall → The Great Hall.");
    expect(k.changed).toEqual([titles[PITCHES[1].slug]]);
    expect(k.added).toEqual([titles[PITCHES[2].slug]]);
    expect(k.gone).toEqual(["An Old Work"]);
    expect(partsLine(k)).toBe(`The pitch kits: then 3 pitch kits, now 3 pitch kits · changed since: ${titles[PITCHES[1].slug]} · not in this backup: ${titles[PITCHES[2].slug]} · only in this backup: An Old Work.`);
    expect(partsLine(k)).not.toContain("placeholder logline");
    expect(partsHeadline(d)).toMatch(/^The halls and pitch kits have changed since this backup\. In use now: 2 halls, 3 pitch kits\.$/);
  });

  it("reads a library backup's rows as the library does: no halls named means the placeholder hall; a retitled work isn't a changed kit", () => {
    const backup = backupPartsDigest("[]", JSON.stringify(PITCHES.map(kitToRow)), { [PITCHES[0].slug]: "Its Old Title" });
    const d = compareParts(backup, partsDigest([...HALLS], PITCHES, titles));
    expect(d.same).toBe(true);
  });

  it("says plainly when a part can't be read", () => {
    const d = compareParts(backupPartsDigest("{ broken", JSON.stringify({ not: "a list" }), {}), partsDigest([...HALLS], PITCHES, titles));
    expect(d.rows.every((r) => !r.comparable)).toBe(true);
    expect(partsHeadline(d)).toMatch(/can't be compared/);
    expect(partsLine(d.rows[0])).toMatch(/^The halls: this backup's copy doesn't read/);
    expect(partsLine(d.rows[1])).toMatch(/^The pitch kits: this backup's copy doesn't read/);
  });
});
