import { describe, it, expect, vi } from "vitest";

vi.mock("../supabase/client", () => ({ supabaseBrowser: () => { throw new Error("browser client must not be used in tests"); } }));
import { SupabaseStore } from "./supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

type Call = { table: string; op: string; args: unknown[] };

/** Minimal chainable fake of the supabase-js query builder. */
function fakeClient(rows: Record<string, unknown[]>, calls: Call[], error: { message: string } | null = null) {
  return {
    from(table: string) {
      const result = () => ({ data: rows[table] ?? [], error });
      const b: Record<string, unknown> = {};
      for (const op of ["select", "order", "limit", "eq", "delete"]) b[op] = (...args: unknown[]) => (calls.push({ table, op, args }), b);
      b.upsert = (...args: unknown[]) => (calls.push({ table, op: "upsert", args }), Promise.resolve({ data: null, error }));
      b.maybeSingle = () => Promise.resolve({ data: (rows[table] ?? [])[0] ?? null, error });
      b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej);
      return b;
    },
  } as unknown as SupabaseClient;
}

describe("SupabaseStore", () => {
  it("maps rows to models", async () => {
    const calls: Call[] = [];
    const s = new SupabaseStore("u1", fakeClient({
      loans: [{ id: "l", work_slug: "w", period: "hour", borrowed_at: "a", due_at: "b", returned_at: null, renewals: 2 }],
      bookmarks: [{ manuscript_key: "k", work_slug: "w", chapter_index: 3, word_offset: 9, updated_at: "t" }],
    }, calls));
    expect(await s.listLoans()).toEqual([{ id: "l", workSlug: "w", period: "hour", borrowedAt: "a", dueAt: "b", returnedAt: null, renewals: 2 }]);
    expect(await s.getBookmark("k")).toEqual({ manuscriptKey: "k", workSlug: "w", chapterIndex: 3, wordOffset: 9, updatedAt: "t" });
    expect(calls.find((c) => c.op === "eq")?.args).toEqual(["manuscript_key", "k"]);
  });
  it("writes rows with the reader's user_id and snake_case columns", async () => {
    const calls: Call[] = [];
    const s = new SupabaseStore("u1", fakeClient({}, calls));
    await s.saveBookmark({ manuscriptKey: "k", workSlug: "w", chapterIndex: 1, wordOffset: 2, updatedAt: "t" });
    await s.addSession({ id: "s", manuscriptKey: "k", workSlug: "w", at: "t", activeSeconds: 60, wordsRead: 300 });
    const up = calls.filter((c) => c.op === "upsert");
    expect(up[0]).toMatchObject({ table: "bookmarks", args: [{ user_id: "u1", manuscript_key: "k", chapter_index: 1, word_offset: 2 }, { onConflict: "user_id,manuscript_key" }] });
    expect(up[1]).toMatchObject({ table: "reading_sessions", args: [{ user_id: "u1", started_at: "t", active_seconds: 60, words_read: 300 }] });
  });
  it("surfaces errors", async () => {
    const s = new SupabaseStore("u1", fakeClient({}, [], { message: "permission denied" }));
    await expect(s.listLoans()).rejects.toThrow("permission denied");
  });
});
