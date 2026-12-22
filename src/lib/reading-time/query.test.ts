import { describe, it, expect } from "vitest";
import { parseQuery, parseDate, ask, type QueryContext } from "./query";

// Thursday 5 November 2026, 09:00 local
const now = new Date(2026, 10, 5, 9);
const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

describe("parseQuery intents", () => {
  const cases: [string, string][] = [
    ["How long to finish?", "finish"],
    ["how much time is left", "finish"],
    ["time left in this book", "finish"],
    ["How long left in this chapter?", "chapterLeft"],
    ["time remaining in the chapter", "chapterLeft"],
    ["can I finish by Friday?", "byDate"],
    ["could I be done before next Monday", "byDate"],
    ["finish by tomorrow?", "byDate"],
    ["can I finish by the end of the month", "byDate"],
    ["will I finish by Dec 3", "byDate"],
    ["can i finish by 2026-12-01", "byDate"],
    ["finish by 14 January?", "byDate"],
    ["minutes per day to finish in 5 days", "perDay"],
    ["how much a day to finish within two weeks", "perDay"],
    ["finish in a week", "perDay"],
    ["if I read 20 minutes a day when will I finish", "atPace"],
    ["half an hour a day?", "atPace"],
    ["an hour each night", "atPace"],
    ["what is the meaning of life", "unknown"],
    ["", "unknown"],
  ];
  it.each(cases)("%s → %s", (q, kind) => expect(parseQuery(q, now).kind).toBe(kind));

  it("extracts numbers", () => {
    expect(parseQuery("finish in 5 days", now)).toEqual({ kind: "perDay", days: 5 });
    expect(parseQuery("within two weeks", now)).toEqual({ kind: "perDay", days: 14 });
    expect(parseQuery("20 minutes a day", now)).toEqual({ kind: "atPace", minutesPerDay: 20 });
    expect(parseQuery("1.5 hours per day", now)).toEqual({ kind: "atPace", minutesPerDay: 90 });
  });
});

describe("parseDate", () => {
  it("weekdays resolve to the upcoming day (today counts)", () => {
    expect(ymd(parseDate("by friday", now)!.date)).toEqual([2026, 11, 6]);
    expect(ymd(parseDate("by thursday", now)!.date)).toEqual([2026, 11, 5]);
    expect(ymd(parseDate("by next thursday", now)!.date)).toEqual([2026, 11, 12]);
    expect(ymd(parseDate("by mon", now)!.date)).toEqual([2026, 11, 9]);
  });
  it("relative and named dates", () => {
    expect(ymd(parseDate("tomorrow", now)!.date)).toEqual([2026, 11, 6]);
    expect(ymd(parseDate("tonight", now)!.date)).toEqual([2026, 11, 5]);
    expect(ymd(parseDate("end of the month", now)!.date)).toEqual([2026, 11, 30]);
    expect(ymd(parseDate("the weekend", now)!.date)).toEqual([2026, 11, 8]);
    expect(ymd(parseDate("end of the year", now)!.date)).toEqual([2026, 12, 31]);
  });
  it("month names roll to next year when past", () => {
    expect(ymd(parseDate("dec 3", now)!.date)).toEqual([2026, 12, 3]);
    expect(ymd(parseDate("3rd of march", now)!.date)).toEqual([2027, 3, 3]);
    expect(ymd(parseDate("2026-12-01", now)!.date)).toEqual([2026, 12, 1]);
  });
  it("returns null when there is no date", () => expect(parseDate("soon", now)).toBeNull());
});

describe("ask (answers)", () => {
  const ctx: QueryContext = {
    chapters: [
      { index: 0, title: "Chapter 1", wordCount: 2300 },
      { index: 1, title: "Chapter 2", wordCount: 4600 },
    ],
    position: { chapterIndex: 1, wordOffset: 2300 },
    wpm: 230,
    typicalMinutesPerDay: 30,
    now,
    title: "Queenpin",
  };
  it("finish", () => expect(ask("how long to finish", ctx).answer).toBe("About 10 min to finish Queenpin — 2,300 words left at your 230 wpm."));
  it("chapter", () => expect(ask("time left in this chapter", ctx).answer).toContain("10 min left in Chapter 2"));
  it("by date", () => expect(ask("can I finish by friday", ctx).answer).toMatch(/^Yes — about 5 min each of the next 2 days/));
  it("per day", () => expect(ask("finish in 2 days", ctx).answer).toContain("about 5 min a day"));
  it("at pace", () => expect(ask("5 minutes a day", ctx).answer).toContain("finish in 2 days"));
  it("past date", () => expect(ask("finish by 2026-11-01", ctx).answer).toMatch(/already passed/));
  it("help on unknown", () => expect(ask("hello", ctx).answer).toMatch(/^Try:/));
  it("finished book", () => expect(ask("how long", { ...ctx, position: { chapterIndex: 1, wordOffset: 4600 } }).answer).toMatch(/last page/));
});
