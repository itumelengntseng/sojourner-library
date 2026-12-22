import { describe, expect, it } from "vitest";
import { ask, isSeriesQuestion, type ReaderContext } from "@/lib/engine/ask";
import { seriesFacts, suggestedQuestions, SERIES_QUESTION } from "@/lib/librarian";
import { seriesRun } from "@/lib/seriesNeighbours";

const now = new Date("2026-12-22T09:00:00Z"); // a Tuesday
const series = seriesFacts("Placeholder Series", [
  { words: 23000, bookmarkOffset: 0, finished: true },      // read whole
  { words: 23000, bookmarkOffset: 11500, finished: false }, // half
  { words: 23000, bookmarkOffset: 0, finished: false },     // not begun
]);
const ctx: ReaderContext = { wpm: 230, totalWords: 23000, wordsRead: 11500, chapterWordsRemaining: 2000, usualMinutesPerDay: 30, now, series };

describe("the reading-time box answers for a whole series (L13)", () => {
  it("counts a finished work whole and others to their bookmark", () => {
    expect(series).toEqual({ name: "Placeholder Series", works: 3, totalWords: 69000, wordsRead: 34500 });
    expect(seriesFacts("S", [{ words: 100, bookmarkOffset: 500, finished: false }]).wordsRead).toBe(100);
  });
  it("knows a series question", () => {
    expect(isSeriesQuestion("How long to finish the series?")).toBe(true);
    expect(isSeriesQuestion("the whole trilogy")).toBe(true);
    expect(isSeriesQuestion("How long to finish?")).toBe(false);
  });
  it("how long to finish the series: words left across every work", () => {
    const a = ask("How long to finish the series?", ctx);
    expect(a.kind).toBe("time_left");
    if (a.kind === "time_left") expect(a.minutes).toBe(150); // 34,500 words at 230 wpm
    expect(a.text).toBe("About 2 h 30 min to finish the 3 works of Placeholder Series at your pace of 230 words a minute.");
  });
  it("can I finish the series by a date, and minutes a day over N days", () => {
    const no = ask("Can I finish the series by Friday?", ctx);
    expect(no.kind).toBe("deadline");
    expect(no.text.startsWith("Not the 3 works of Placeholder Series at your usual pace.")).toBe(true);
    const yes = ask("Can I finish the series by Friday?", { ...ctx, usualMinutesPerDay: 120 });
    expect(yes.text).toContain("you'll finish the 3 works of Placeholder Series in time");
    const per = ask("How much a day to finish the series in 5 days?", ctx);
    expect(per.kind).toBe("per_day");
    expect(per.text).toBe("Read about 30 min a day to finish the 3 works of Placeholder Series in 5 days.");
  });
  it("this book's answers are unchanged without the word series", () => {
    expect(ask("How long to finish?", ctx).text).toBe("About 50 min to finish at your pace of 230 words a minute.");
  });
  it("the end of the series, a work in no series, and other series questions", () => {
    expect(ask("How long to finish the series?", { ...ctx, series: { ...series, wordsRead: 69000 } }).text).toBe("You've read to the end of the 3 works of Placeholder Series.");
    expect(ask("How long to finish the series?", { ...ctx, series: undefined }).text).toBe("This work isn't part of a series on these shelves.");
    expect(ask("Where are my notes in the series?", ctx).text.startsWith(`Try: "${SERIES_QUESTION}"`)).toBe(true);
  });
  it("offers the series question only for a work in a series, and lists the series in order", () => {
    expect(suggestedQuestions({ wordsRead: 0, totalWords: 10, series })).toContain(SERIES_QUESTION);
    expect(suggestedQuestions({ wordsRead: 0, totalWords: 10 })).not.toContain(SERIES_QUESTION);
    expect(seriesRun([{ slug: "a", series: "S" }, { slug: "b", series: null }, { slug: "c", series: " s" }], "c").map((w) => w.slug)).toEqual(["a", "c"]);
  });
});
