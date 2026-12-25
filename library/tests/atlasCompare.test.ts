import { describe, expect, it, vi } from "vitest";
import { atlasDiffHeadline, atlasDiffLine, atlasDigest, backupAtlasDigest, compareAtlas } from "@/lib/atlasCompare";
import { checkBackup } from "@/lib/backupCheck";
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
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("L52: a backup's family wall and timeline against the copies in use", () => {
  it("matches the copies in use exactly when nothing has changed, and carries no notes", async () => {
    const r = checkBackup(await previewZip());
    expect(r.atlas?.people).toHaveLength(LINEAGE.people.length);
    expect(r.atlas?.places).toHaveLength(TIMELINE.places.length);
    expect(r.atlas?.events).toHaveLength(TIMELINE.events.length);
    const d = compareAtlas(r.atlas!, atlasDigest(LINEAGE, TIMELINE));
    expect(d.same).toBe(true);
    expect(d.rows.map(atlasDiffLine).filter(Boolean)).toEqual([]);
    expect(atlasDiffHeadline(d)).toBe(`The family wall and timeline match the copies in use (${LINEAGE.people.length} people, ${TIMELINE.places.length} places, ${TIMELINE.events.length} events).`);
    // the digest the page sends has ids, names and short fingerprints only: no notes, relations or dates
    const sent = JSON.stringify(atlasDigest(LINEAGE, TIMELINE));
    expect(sent).not.toContain("not part of the canon");
    expect(sent).not.toContain("parents");
    for (const e of TIMELINE.events) expect(sent).not.toContain(`"${e.date}"`);
  });

  it("names people, places and events added, gone and renamed since, and counts other changes", () => {
    const lin = clone(LINEAGE), tl = clone(TIMELINE);
    const backup = backupAtlasDigest(JSON.stringify(LINEAGE), JSON.stringify(TIMELINE));
    lin.people.push({ id: "placeholder-new-one", name: "Placeholder New One", isPlaceholder: true, parents: [], partners: [], appearsIn: [] });
    const goneName = lin.people.find((p) => p.id === "placeholder-elder-c")!.name;
    lin.people = lin.people.filter((p) => p.id !== "placeholder-elder-c").map((p) => ({ ...p, parents: p.parents.filter((x) => x !== "placeholder-elder-c") }));
    lin.people[0].name = "Placeholder Elder Renamed";
    tl.events[0].date = "1901";
    tl.places.pop();
    const d = compareAtlas(backup, atlasDigest(lin, tl));
    expect(d.same).toBe(false);
    const [people, places, events] = d.rows;
    expect(people.added).toEqual(["Placeholder New One"]);
    expect(people.gone).toEqual([goneName]);
    expect(people.renamed).toEqual([{ from: "Placeholder Elder A", to: "Placeholder Elder Renamed" }]);
    expect(people.changed).toBe(1); // the child whose parent went
    expect(atlasDiffLine(people)).toBe(`The family wall: then ${LINEAGE.people.length} people, now ${LINEAGE.people.length} people · added Placeholder New One · gone ${goneName} · renamed Placeholder Elder A → Placeholder Elder Renamed · 1 other changed.`);
    expect(places.gone).toEqual([TIMELINE.places[TIMELINE.places.length - 1].name]);
    expect(atlasDiffLine(places)).toMatch(/^The timeline's places: then \d+ places, now \d+ places? · gone .+\.$/);
    expect(events.changed).toBe(1);
    expect(atlasDiffLine(events)).toMatch(/· 1 other changed\.$/);
    expect(atlasDiffHeadline(d)).toMatch(/^The family wall and timeline have changed since this backup\. In use now: /);
  });

  it("says plainly when the backup's copy can't be read, and shortens long name lists", () => {
    const backup = backupAtlasDigest("{ not json", JSON.stringify({ places: "nope", events: [] }));
    const d = compareAtlas(backup, atlasDigest(LINEAGE, TIMELINE));
    expect(d.same).toBe(false);
    expect(d.rows.every((r) => !r.comparable)).toBe(true);
    expect(atlasDiffHeadline(d)).toMatch(/can't be compared/);
    expect(atlasDiffLine(d.rows[0])).toMatch(/^The family wall: this backup's copy doesn't read as the library's own/);
    const big = clone(LINEAGE);
    for (let i = 0; i < 5; i++) big.people.push({ id: `placeholder-extra-${i}`, name: `Placeholder Extra ${i}`, isPlaceholder: true, parents: [], partners: [], appearsIn: [] });
    const empty = backupAtlasDigest(JSON.stringify({ title: "x", people: [] }), JSON.stringify(TIMELINE));
    const many = compareAtlas(empty, atlasDigest(big, TIMELINE)).rows[0];
    expect(many.added).toHaveLength(12);
    expect(atlasDiffLine(many)).toMatch(/^The family wall: then 0 people, now 12 people · added (?:[^,]+, ){7}[^,]+ and 4 more\.$/);
  });
});
