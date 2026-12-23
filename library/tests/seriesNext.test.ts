import { describe, expect, it } from "vitest";
import { ask, isNextInSeriesQuestion, NEXT_IN_SERIES_QUESTION, type ReaderContext, type SeriesFacts } from "@/lib/engine/ask";
import { SERIES_QUESTION, suggestedQuestions } from "@/lib/librarian";

const now = new Date("2026-12-23T09:00:00Z");
const base: SeriesFacts = { name: "Placeholder Series", works: 3, totalWords: 69000, wordsRead: 34500 };
const ctx = (series?: SeriesFacts): ReaderContext => ({ wpm: 230, totalWords: 23000, wordsRead: 11500, chapterWordsRemaining: 2000, usualMinutesPerDay: 30, now, series });

describe("what should I read next in the series? (L15)", () => {
  it("knows the question, and leaves dates, chapters and plain time questions alone", () => {
    for (const q of [NEXT_IN_SERIES_QUESTION, "what's next?", "What’s next in the trilogy", "Which book should I read next?", "what do I start next", "What comes next?"])
      expect(isNextInSeriesQuestion(q), q).toBe(true);
    for (const q of ["Can I finish the series by next Friday?", "How long to finish the series?", "Which chapter should I read next?", "How much a day to finish by next week?", "next", "Time left in this chapter?"])
      expect(isNextInSeriesQuestion(q), q).toBe(false);
  });
  it("names another work not yet begun, with its length at the reader's pace", () => {
    const a = ask(NEXT_IN_SERIES_QUESTION, ctx({ ...base, next: { title: "Placeholder Work Two", minutes: 100, started: false, current: false } }));
    expect(a).toEqual({ kind: "series_next", title: "Placeholder Work Two", minutes: 100,
      text: "Placeholder Work Two, the first of the 3 works of Placeholder Series you haven't finished. About 1 h 40 min at your pace." });
  });
  it("says so when the next is begun, or is the work the reader is looking at", () => {
    expect(ask("what's next?", ctx({ ...base, next: { title: "Placeholder Work Two", minutes: 50, started: true, current: false } })).text)
      .toBe("Placeholder Work Two, the first of the 3 works of Placeholder Series you haven't finished. About 50 min left in it (you've begun it) at your pace.");
    expect(ask("what's next?", ctx({ ...base, next: { title: "Placeholder Work One", minutes: 50, started: true, current: true } })).text)
      .toBe("This one: Placeholder Work One is the first of the 3 works of Placeholder Series you haven't finished. About 50 min left at your pace.");
  });
  it("says the whole series is read, and that a work in no series has none", () => {
    expect(ask(NEXT_IN_SERIES_QUESTION, ctx({ ...base, next: null }))).toEqual({ kind: "series_next", title: null, minutes: 0, text: "You've read the whole series: all the 3 works of Placeholder Series." });
    expect(ask(NEXT_IN_SERIES_QUESTION, ctx()).text).toBe("This work isn't part of a series on these shelves.");
  });
  it("is offered as a chip once the series' next work is known, after the series time question", () => {
    const q = suggestedQuestions({ wordsRead: 0, totalWords: 100, series: { ...base, next: null } });
    expect(q.slice(-2)).toEqual([SERIES_QUESTION, NEXT_IN_SERIES_QUESTION]);
    expect(suggestedQuestions({ wordsRead: 0, totalWords: 100, series: base })).not.toContain(NEXT_IN_SERIES_QUESTION);
    expect(suggestedQuestions({ wordsRead: 0, totalWords: 100 })).not.toContain(NEXT_IN_SERIES_QUESTION);
  });
  it("the series time questions still answer as before", () => {
    expect(ask("Can I finish the series by next Friday?", ctx({ ...base, next: null })).kind).toBe("deadline");
  });
});
