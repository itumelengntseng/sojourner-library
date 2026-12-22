import { describe, it, expect } from "vitest";
import { LocalStore, memoryKV } from "./local";
import { borrow, renew, giveBack, currentLoans } from "./actions";
import { activeLoanFor } from "../checkout/loans";

const now = new Date(2026, 10, 5, 10);
const later = (h: number) => new Date(now.getTime() + h * 3_600_000);

describe("LocalStore", () => {
  it("namespaces by reader", async () => {
    const kv = memoryKV();
    const a = new LocalStore(kv, "a");
    const b = new LocalStore(kv, "b");
    await borrow(a, "queenpin", "hour", now);
    expect(await a.listLoans()).toHaveLength(1);
    expect(await b.listLoans()).toHaveLength(0);
  });
  it("upserts bookmarks per manuscript", async () => {
    const s = new LocalStore(memoryKV(), "r");
    await s.saveBookmark({ manuscriptKey: "w@historical", workSlug: "w", chapterIndex: 1, wordOffset: 10, updatedAt: "t1" });
    await s.saveBookmark({ manuscriptKey: "w@historical", workSlug: "w", chapterIndex: 2, wordOffset: 0, updatedAt: "t2" });
    await s.saveBookmark({ manuscriptKey: "w@composite", workSlug: "w", chapterIndex: 0, wordOffset: 5, updatedAt: "t3" });
    expect(await s.listBookmarks()).toHaveLength(2);
    expect((await s.getBookmark("w@historical"))?.chapterIndex).toBe(2);
  });
  it("stores sessions and highlights; deletes highlights", async () => {
    const s = new LocalStore(memoryKV(), "r");
    await s.addSession({ id: "s1", manuscriptKey: "k", workSlug: "w", at: now.toISOString(), activeSeconds: 120, wordsRead: 400 });
    await s.saveHighlight({ id: "h1", manuscriptKey: "k", workSlug: "w", chapterIndex: 0, startWord: 1, endWord: 4, text: "x", note: null, color: "ochre", createdAt: "" });
    await s.saveHighlight({ id: "h2", manuscriptKey: "j", workSlug: "w", chapterIndex: 0, startWord: 1, endWord: 4, text: "y", note: "n", color: "sky", createdAt: "" });
    expect(await s.listSessions()).toHaveLength(1);
    expect(await s.listHighlights("k")).toHaveLength(1);
    await s.deleteHighlight("h1");
    expect(await s.listHighlights()).toHaveLength(1);
  });
  it("survives corrupt storage", async () => {
    const kv = memoryKV();
    kv.setItem("sl:r:loans", "{not json");
    expect(await new LocalStore(kv, "r").listLoans()).toEqual([]);
  });
});

describe("loan actions", () => {
  it("borrow → renew → return, and expiry persists the return", async () => {
    const s = new LocalStore(memoryKV(), "r");
    await borrow(s, "atlas-1", "hour", now);
    await expect(borrow(s, "atlas-1", "hour", now)).rejects.toThrow(/already/);
    const r = await renew(s, "atlas-1", "guest", later(0.5));
    expect(Date.parse(r.dueAt)).toBe(later(2).getTime());
    await giveBack(s, "atlas-1", later(1));
    expect(activeLoanFor(await currentLoans(s, later(1)), "atlas-1", later(1))).toBeNull();

    await borrow(s, "atlas-2", "hour", now);
    const loans = await currentLoans(s, later(3));
    expect(loans.find((l) => l.workSlug === "atlas-2")!.returnedAt).not.toBeNull();
    expect((await s.listLoans()).find((l) => l.workSlug === "atlas-2")!.returnedAt).not.toBeNull();
  });
});
