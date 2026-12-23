import { describe, expect, it } from "vitest";
import { ask, DUE_QUESTION, isDueQuestion } from "@/lib/engine/ask";
import type { Loan } from "@/lib/engine/checkout";
import { librarianFacts, roomLoan, suggestedQuestions, toReaderContext } from "@/lib/librarian";
import { finishBeforeDue, renewFinish } from "@/lib/loanDesk";

// L25: the librarian answers "Can I finish it before it's due?" with the slip's verdict (L19) and the desk's renewal line (L23).
const H = 3_600_000, D = 24 * H;
const NOW = Date.parse("2026-12-23T08:00:00Z");
const loan = (o: Partial<Loan> = {}): Loan => ({ id: "l", workId: "w", readerId: "r", period: "hour", borrowedAt: NOW - 600_000, dueAt: NOW + 50 * 60_000, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: 0 }, ...o });
const facts = (minutes: number, l: Loan | null | undefined, read = 0) =>
  librarianFacts({ chapters: [{ position: 1, title: "One", words: 230 * minutes }] as never, bookmarkOffset: read, wpm: 230, usualMinutesPerDay: 30, loan: l });
const say = (f: ReturnType<typeof facts>, q = DUE_QUESTION, at = NOW) => ask(q, toReaderContext(f, new Date(at)));

describe("can I finish it before it's due? (L25)", () => {
  it("knows the question, and leaves dates, chapters and the series alone", () => {
    for (const q of [DUE_QUESTION, "can I finish before it’s due", "Will I be done before the loan ends?", "Is there time before I have to return it?", "how long do I need to read a day before it's due?"])
      expect(isDueQuestion(q), q).toBe(true);
    for (const q of ["Can I finish by Friday?", "How long to finish?", "Can I finish the series before it's due?", "Time left in this chapter?", "How long have I read this book?", "How much a day to finish in 2 weeks?"])
      expect(isDueQuestion(q), q).toBe(false);
  });
  it("says yes with the slip's own line when it fits", () => {
    const l = loan({ period: "two_weeks", dueAt: NOW + 3 * D });
    const slip = finishBeforeDue({ remainingWords: 230 * 100, wpm: 230, now: NOW, dueAt: l.dueAt, usualMinutesPerDay: 30, renewalsLeft: 3 })!;
    expect(say(facts(100, l))).toEqual({ kind: "due", possible: true, text: `Yes. ${slip.line}` });
  });
  it("says no with the slip's line and what renewing would change", () => {
    const r = renewFinish(loan(), { remainingWords: 230 * 80, wpm: 230, now: NOW, usualMinutesPerDay: 30 })!;
    expect(say(facts(80, loan()))).toEqual({ kind: "due", possible: false, text: `Not in the time left. About 1 h 20 min of reading is left — more than the 50 min before it's due. ${r.line}` });
    expect(say(facts(400, loan({ period: "two_weeks", dueAt: NOW + 3 * D }))).text).toMatch(/^Not at your usual pace\. About .+ a day to finish .+ a day\. Renewing makes it due back /);
  });
  it("offers no renewal once none is left", () => {
    expect(say(facts(80, loan({ renewals: 3 }))).text).toBe("Not in the time left. About 1 h 20 min of reading is left — more than the 50 min before it's due.");
  });
  it("reads the clock when asked: a loan that has since come due is no longer on loan", () => {
    expect(say(facts(40, loan())).text).toMatch(/^Yes\./);
    expect(say(facts(40, loan()), DUE_QUESTION, NOW + 20 * 60_000).text).toMatch(/^Not in the time left\./);
    expect(say(facts(40, loan()), DUE_QUESTION, NOW + H).text).toBe("This book isn't on loan to you.");
  });
  it("is plain about no loan, a copy that doesn't know the loan, and the end of the book", () => {
    expect(say(facts(80, null)).text).toBe("This book isn't on loan to you.");
    expect(say(facts(80, undefined)).text).toContain("The loan desk on this book's page");
    expect(say(facts(80, loan(), 230 * 80)).text).toBe("You're at the end of this book.");
  });
  it("offers the chip only on an open loan with something left to read", () => {
    expect(suggestedQuestions(facts(80, loan()))).toContain(DUE_QUESTION);
    for (const f of [facts(80, null), facts(80, undefined), facts(80, loan(), 230 * 80)]) expect(suggestedQuestions(f)).not.toContain(DUE_QUESTION);
  });
});

describe("in the reading room (L26)", () => {
  const room = { loanId: "l", dueAt: NOW + 50 * 60_000, period: "hour" as const, renewalsLeft: 3, borrowedAt: NOW - 600_000 };
  it("answers as the work page does for the same loan and place", () => {
    for (const renewals of [0, 2, 3])
      expect(say(facts(80, roomLoan({ ...room, renewalsLeft: 3 - renewals })))).toEqual(say(facts(80, loan({ renewals }))));
  });
  it("counts from the page the reader is on", () => {
    expect(say(facts(80, roomLoan(room))).text).toMatch(/^Not in the time left\./);
    expect(say(facts(80, roomLoan(room), 230 * 45)).text).toBe("Yes. About 35 min of reading finishes it before it's due.");
  });
  it("offers nothing in the proof copy, which has no loan", () => {
    const proof = roomLoan({ loanId: "", dueAt: 0 });
    expect(proof).toBeUndefined();
    expect(suggestedQuestions(facts(80, proof))).not.toContain(DUE_QUESTION);
  });
});
