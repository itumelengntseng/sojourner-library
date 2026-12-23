import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { deskDaysTo, finishBeforeDue } from "@/lib/loanDesk";
import type { Loan } from "@/lib/engine/checkout";

// L19: the due-date slip says what finishing the work before the loan is due asks, at the reader's pace.
vi.mock("@/app/works/[slug]/actions", () => ({ deskAction: async () => ({ ok: false, message: "" }) }));
const { LoanDesk } = await import("@/components/LoanDesk");

const H = 3_600_000, D = 86_400_000;
// 10:00 in Johannesburg (UTC+2)
const NOW = Date.parse("2026-12-23T08:00:00Z");

describe("desk days to the due day (L19)", () => {
  it("counts today and the due day, in the desk's time zone", () => {
    expect(deskDaysTo(NOW, NOW + 2 * H)).toBe(1);
    expect(deskDaysTo(NOW, NOW + 3 * D)).toBe(4);
    // 23:30 on the 23rd in Johannesburg is 21:30Z; due 00:30 on the 25th SA is 22:30Z on the 24th
    expect(deskDaysTo(Date.parse("2026-12-23T21:30:00Z"), Date.parse("2026-12-24T22:30:00Z"))).toBe(3);
  });
});

describe("finishing before the loan is due (L19)", () => {
  const base = { wpm: 230, now: NOW, usualMinutesPerDay: 30, renewalsLeft: 3 };
  it("gives the minutes a day for a loan of days, today counting, and says it fits the usual pace", () => {
    const f = finishBeforeDue({ ...base, remainingWords: 230 * 100, dueAt: NOW + 3 * D })!;
    expect(f.days).toBe(4);
    expect(f.minutesNeeded).toBe(100);
    expect(f.minutesPerDay).toBe(25);
    expect(f.fits).toBe(true);
    expect(f.line).toBe("About 25 min a day finishes it before it's due (4 days, today counts).");
  });
  it("says when it won't fit the usual pace, and offers a renewal while one is left", () => {
    const f = finishBeforeDue({ ...base, remainingWords: 230 * 400, dueAt: NOW + 3 * D })!;
    expect(f.minutesPerDay).toBe(100);
    expect(f.fits).toBe(false);
    expect(f.line).toBe("About 1 h 40 min a day to finish before it's due (4 days, today counts) — more than your usual 30 min a day. Renew it for more time.");
    expect(finishBeforeDue({ ...base, renewalsLeft: 0, remainingWords: 230 * 400, dueAt: NOW + 3 * D })!.line).not.toContain("Renew");
  });
  it("compares the reading left with the hours left on a loan due within a day", () => {
    const fits = finishBeforeDue({ ...base, remainingWords: 230 * 40, dueAt: NOW + 4 * H })!;
    expect(fits.days).toBeNull();
    expect(fits.fits).toBe(true);
    expect(fits.line).toBe("About 40 min of reading finishes it before it's due.");
    const tight = finishBeforeDue({ ...base, remainingWords: 230 * 90, dueAt: NOW + H })!;
    expect(tight.fits).toBe(false);
    expect(tight.line).toBe("About 1 h 30 min of reading is left — more than the 1 h before it's due. Renew it for more time.");
  });
  it("says nothing at the end of the book, once due, or without a pace", () => {
    expect(finishBeforeDue({ ...base, remainingWords: 0, dueAt: NOW + D })).toBeNull();
    expect(finishBeforeDue({ ...base, remainingWords: 500, dueAt: NOW - 1 })).toBeNull();
    expect(finishBeforeDue({ ...base, wpm: 0, remainingWords: 500, dueAt: NOW + D })).toBeNull();
  });
});

describe("the slip at the loan desk (L19)", () => {
  const loan = (o: Partial<Loan>): Loan => ({ id: "l", workId: "w", readerId: "me", period: "two_weeks", borrowedAt: NOW - 1000, dueAt: NOW + 3 * D, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: 0 }, ...o });
  const desk = (loans: Loan[]) => ({ mode: "preview" as const, readerId: "me", workId: "w", loans });
  it("shows the line on an open loan's slip, from the bookmark on, at the reader's usual minutes", () => {
    const html = renderToStaticMarkup(<LoanDesk desk={desk([loan({ bookmark: { chapterIndex: 0, wordOffset: 230 * 20 } })])} slug="w" title="T" now={NOW} totalWords={230 * 120} wpm={230} minutesPerDay={20} />);
    const slip = html.slice(html.indexOf("Date-due slip"), html.indexOf("</article>"));
    expect(slip).toContain("About 25 min a day to finish before it&#x27;s due (4 days, today counts) — more than your usual 20 min a day. Renew it for more time.");
  });
  it("is quiet on a returned loan, or without the book's length", () => {
    expect(renderToStaticMarkup(<LoanDesk desk={desk([loan({ returnedAt: NOW - 500 })])} slug="w" title="T" now={NOW} totalWords={9200} wpm={230} />)).not.toContain("data-finish-before-due");
    expect(renderToStaticMarkup(<LoanDesk desk={desk([loan({})])} slug="w" title="T" now={NOW} />)).not.toContain("data-finish-before-due");
  });
});
