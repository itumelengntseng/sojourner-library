import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/app/works/[slug]/actions", () => ({ deskAction: async () => ({ ok: false, message: "" }) }));
import { finishBeforeDue, renewFinish, stampDate } from "@/lib/loanDesk";
import type { Loan } from "@/lib/engine/checkout";
import { LoanDesk } from "@/components/LoanDesk";

// L23: beside Renew, what renewing would change in the slip's "finish before it's due" verdict.
const H = 3_600_000, D = 24 * H;
const NOW = Date.parse("2026-12-23T08:00:00Z");
const loan = (o: Partial<Loan> = {}): Loan => ({ id: "l", workId: "w", readerId: "r", period: "hour", borrowedAt: NOW - 10 * 60_000, dueAt: NOW + 50 * 60_000, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: 0 }, ...o });

describe("what renewing would change (L23)", () => {
  it("gives the renewed due date and the slip's own line for it", () => {
    const r = renewFinish(loan(), { remainingWords: 230 * 80, wpm: 230, now: NOW, usualMinutesPerDay: 30 })!;
    expect(r.dueAt).toBe(NOW + 50 * 60_000 + H);
    const then = finishBeforeDue({ remainingWords: 230 * 80, wpm: 230, now: NOW, dueAt: r.dueAt, usualMinutesPerDay: 30, renewalsLeft: 2 })!;
    expect(r.fits).toBe(then.fits);
    expect(r.fits).toBe(true);
    expect(r.line).toBe(`Renewing makes it due back ${stampDate(r.dueAt)}: about 1 h 20 min of reading finishes it before it's due.`);
  });
  it("says so when renewing still won't be enough, without offering another renewal", () => {
    const r = renewFinish(loan(), { remainingWords: 230 * 300, wpm: 230, now: NOW, usualMinutesPerDay: 30 })!;
    expect(r.fits).toBe(false);
    expect(r.line).toMatch(/^Renewing makes it due back .+: about 5 h of reading is left — more than the 1 h 50 min before it's due\.$/);
  });
  it("is nothing when no renewal is left, when the loan already fits, at the end of the book, or once returned", () => {
    const a = { remainingWords: 230 * 80, wpm: 230, now: NOW, usualMinutesPerDay: 30 };
    expect(renewFinish(loan({ renewals: 3 }), a)).toBeNull();
    expect(renewFinish(loan(), { ...a, remainingWords: 230 * 10 })).toBeNull();
    expect(renewFinish(loan(), { ...a, remainingWords: 0 })).toBeNull();
    expect(renewFinish(loan({ returnedAt: NOW - 1000 }), a)).toBeNull();
  });
  it("a two-week loan: the minutes a day against the usual, after renewing", () => {
    const l = loan({ period: "two_weeks", dueAt: NOW + 2 * D });
    const r = renewFinish(l, { remainingWords: 230 * 120, wpm: 230, now: NOW, usualMinutesPerDay: 30 })!;
    expect(r.line).toMatch(/^Renewing makes it due back .+: about 8 min a day finishes it before it's due \(17 days, today counts\)\.$/);
  });
  it("shows beside Renew on the loan desk only when the loan won't finish as it stands", () => {
    const desk = (l: Loan) => ({ mode: "preview" as const, workId: "w", readerId: "r", loans: [l] });
    const late = renderToStaticMarkup(<LoanDesk desk={desk(loan())} slug="w" title="W" now={NOW} totalWords={230 * 80} wpm={230} minutesPerDay={30} />);
    expect(late).toContain("data-renew-finish");
    expect(late).toContain("Renewing makes it due back");
    const fits = renderToStaticMarkup(<LoanDesk desk={desk(loan())} slug="w" title="W" now={NOW} totalWords={230 * 20} wpm={230} minutesPerDay={30} />);
    expect(fits).not.toContain("data-renew-finish");
    const noneLeft = renderToStaticMarkup(<LoanDesk desk={desk(loan({ renewals: 3 }))} slug="w" title="W" now={NOW} totalWords={230 * 80} wpm={230} minutesPerDay={30} />);
    expect(noneLeft).not.toContain("data-renew-finish");
  });
});

// L24: the card's On loan now carries the same line under a loan that won't finish in time.
import { renewLines } from "@/lib/bookLeftStore";
import { OnLoanNow } from "@/components/OnLoanNow";
import { onLoanNow, type OnLoan } from "@/lib/loanDesk";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => null }));

describe("what renewing would change, on the card (L24)", () => {
  const works = { w: { slug: "w", title: "W" } };
  it("equals the loan desk's line for the same loan; nothing when it fits or no renewal is left", () => {
    const [on] = onLoanNow([loan()], "r", works, NOW);
    const a = { remainingWords: 230 * 80, wpm: 230, now: NOW, usualMinutesPerDay: 30 };
    expect(on.period).toBe("hour");
    expect(renewLines([on], { w: 230 * 80 }, 230, 30, NOW)).toEqual({ w: renewFinish(loan(), a)!.line });
    expect(renewLines([on], { w: 230 * 20 }, 230, 30, NOW)).toEqual({});
    const [spent] = onLoanNow([loan({ renewals: 3 })], "r", works, NOW);
    expect(renewLines([spent], { w: 230 * 80 }, 230, 30, NOW)).toEqual({});
    expect(renewLines([{ ...on, period: undefined } as OnLoan], { w: 230 * 80 }, 230, 30, NOW)).toEqual({});
  });
  it("shows under the loan on the card", () => {
    const [on] = onLoanNow([loan()], "r", works, NOW);
    const html = renderToStaticMarkup(<OnLoanNow loans={[on]} renewBy={{ w: "Renewing makes it due back X: about 1 h of reading finishes it before it's due." }} />);
    expect(html.match(/data-renew-finish/g)?.length).toBe(1);
    expect(renderToStaticMarkup(<OnLoanNow loans={[on]} />)).not.toContain("data-renew-finish");
  });
});
