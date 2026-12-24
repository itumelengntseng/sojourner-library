import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rows = {
  works: [
    { id: "1", slug: "kept", title: "Kept Work", visibility: "owner", archived_at: null },
    { id: "2", slug: "shared", title: "Shared Work", visibility: "members", archived_at: null },
  ],
  chapters: [
    { id: "a", work_id: "1", position: 1, title: "One", archived_at: null },
    { id: "b", work_id: "2", position: 1, title: "One", archived_at: null },
  ],
  chapter_texts: [{ chapter_id: "a", body_md: "The road." }, { chapter_id: "b", body_md: "A road, and a road again." }],
} as Record<string, Record<string, unknown>[]>;
let asked: string[] = [];
let reply: { supabase: unknown; reason: string };
// a stand-in for the query builder that really applies the filters
const from = (table: string) => {
  let out = rows[table];
  const q = {
    select: () => q, order: () => q, limit: () => q,
    is: (k: string, v: unknown) => { out = out.filter((r) => r[k] === v); return q; },
    eq: (k: string, v: unknown) => { out = out.filter((r) => r[k] === v); return q; },
    in: (k: string, v: unknown[]) => { out = out.filter((r) => v.includes(r[k])); if (table === "chapter_texts") asked.push(...(v as string[])); return q; },
    then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: out }).then(ok),
  };
  return q;
};
vi.mock("@/lib/writersRoom", () => ({ ownerClient: async () => reply }));
import { findAcrossWorks } from "@/lib/roomFind";
import { roomFindCsv, roomFindSummary, type RoomFindResult } from "@/lib/engine/find";

const get = async (...a: unknown[]): Promise<RoomFindResult> => {
  const r = await findAcrossWorks(a[0], a[1], a[2], a[3]);
  if (!r.ok) throw new Error(r.error);
  return r.result;
};

describe("L46 only works shared with readers", () => {
  beforeEach(() => { asked = []; reply = { supabase: { from }, reason: "ok" }; });
  it("looks in shared works alone, never reading a kept draft's text; the count and download say so", async () => {
    const r = await get("road", "", "", true);
    expect(r.perWork).toEqual([{ slug: "shared", title: "Shared Work", found: 2 }]);
    expect(asked).toEqual(["b"]);
    expect(roomFindSummary("road", r)).toBe("“road” is found 2 times in 1 shared work; 1 sentence below.");
    expect(roomFindCsv("road", r)).toContain("“road” found 2 times in 1 shared work; 1 sentence listed");
    expect(roomFindSummary("zebra", await get("zebra", "", "", true))).toBe("“zebra” isn't in any work shared with readers.");
  });
  it("without it, or for a work chosen by name, drafts are looked in as before", async () => {
    const every = await get("road", "", "", false);
    expect([every.works, every.found, every.shared]).toEqual([2, 3, undefined]);
    const one = await get("road", "kept", "", true);
    expect([one.work, one.found, one.shared]).toEqual(["Kept Work", 1, undefined]);
  });
  it("says so plainly when nothing is shared, and stays the Keeper's", async () => {
    reply = { supabase: null, reason: "preview" };
    expect(roomFindSummary("manuscript", await get("manuscript", "", "", true))).toBe("“manuscript” isn't in any work shared with readers.");
    reply = { supabase: null, reason: "not-owner" };
    expect((await findAcrossWorks("road", "", "", true)).ok).toBe(false);
  });
});
