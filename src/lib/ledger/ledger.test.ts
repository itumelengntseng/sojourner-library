import { describe, it, expect } from "vitest";
import { streaks, secondsPerWork, secondsPerDay, notesToMarkdown, formatHours, loanHistory } from "./ledger";
import type { Highlight, ReadingSession } from "../store/types";

const s = (day: number, seconds: number, work = "w", hour = 20): ReadingSession => ({
  id: `${day}-${hour}-${work}`, manuscriptKey: work, workSlug: work, at: new Date(2026, 10, day, hour).toISOString(), activeSeconds: seconds, wordsRead: 100,
});

describe("ledger aggregates", () => {
  it("hours per work and per day", () => {
    const xs = [s(1, 600, "a"), s(1, 300, "b"), s(2, 1200, "a")];
    expect(secondsPerWork(xs)).toEqual({ a: 1800, b: 300 });
    expect(secondsPerDay(xs)).toEqual({ "2026-11-01": 900, "2026-11-02": 1200 });
    expect(formatHours(5400)).toBe("1 h 30 min");
    expect(formatHours(600)).toBe("10 min");
  });
});

describe("streaks", () => {
  const now = new Date(2026, 10, 5, 12);
  it("counts consecutive days ending today", () => {
    expect(streaks([s(3, 300), s(4, 300), s(5, 300)], now)).toEqual({ current: 3, longest: 3, readToday: true });
  });
  it("keeps yesterday's streak alive until today ends", () => {
    expect(streaks([s(3, 300), s(4, 300)], now)).toMatchObject({ current: 2, readToday: false });
  });
  it("breaks on a gap and tracks the longest run", () => {
    expect(streaks([s(1, 300), s(2, 300), s(3, 300), s(5, 300)], now)).toEqual({ current: 1, longest: 3, readToday: true });
  });
  it("ignores days under a minute", () => {
    expect(streaks([s(4, 30), s(5, 300)], now)).toMatchObject({ current: 1, longest: 1 });
  });
  it("crosses month boundaries", () => {
    const n = new Date(2026, 11, 1, 9);
    const xs = [new Date(2026, 10, 29), new Date(2026, 10, 30), new Date(2026, 11, 1)].map((d, i) => ({ ...s(1, 300), id: String(i), at: d.toISOString() }));
    expect(streaks(xs, n).current).toBe(3);
  });
});

describe("notes export", () => {
  const h = (o: Partial<Highlight>): Highlight => ({ id: "x", manuscriptKey: "q", workSlug: "q", chapterIndex: 0, startWord: 0, endWord: 3, text: "words", note: null, color: "ochre", createdAt: "", ...o });
  const ctx = { readerName: "Itu", now: new Date(2026, 10, 5), manuscripts: { q: { title: "Queenpin", edition: "Single edition", chapterTitles: { 0: "Chapter 1", 2: "Chapter 3" } } } };
  it("groups by book and chapter in reading order with notes", () => {
    const md = notesToMarkdown([h({ id: "b", chapterIndex: 2, text: "later", note: "A thought." }), h({ id: "a", text: "first" })], ctx);
    expect(md).toContain("# Reading notes — The Sojourner Library");
    expect(md).toContain("_Exported 5 November 2026 · Itu_");
    expect(md).toContain("## Queenpin — Itumeleng Ntseng");
    expect(md.indexOf("> first")).toBeLessThan(md.indexOf("### Chapter 3"));
    expect(md).toContain("> later\n\nA thought.");
  });
  it("handles no notes", () => expect(notesToMarkdown([], ctx)).toContain("No highlights"));
  it("history newest first", () => {
    const l = (id: string, at: string) => ({ id, workSlug: "w", period: "hour" as const, borrowedAt: at, dueAt: at, returnedAt: null, renewals: 0 });
    expect(loanHistory([l("a", "2026-01-01"), l("b", "2026-02-01")]).map((x) => x.id)).toEqual(["b", "a"]);
  });
});
