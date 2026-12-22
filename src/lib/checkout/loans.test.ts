import { describe, it, expect } from "vitest";
import {
  checkout, dueDateFor, loanStatus, renewLoan, canRenew, returnLoan, settleExpired, activeLoanFor,
  CheckoutError, MAX_GUEST_RENEWALS, timeUntilDue, type Loan,
} from "./loans";

const at = (h: number, m = 0, day = 5) => new Date(2026, 10, day, h, m);
const borrow = (period: Loan["period"], now: Date, loans: Loan[] = []) =>
  checkout({ loans, workSlug: "queenpin", period, now, id: "L1" });

describe("due dates", () => {
  it("hour, 3 days, 2 weeks", () => {
    expect(dueDateFor("hour", at(10)).getTime()).toBe(at(11).getTime());
    expect(dueDateFor("3days", at(10)).getTime()).toBe(at(10, 0, 8).getTime());
    expect(dueDateFor("2weeks", at(10)).getTime()).toBe(at(10, 0, 19).getTime());
  });
  it("evening is until 23:59 tonight", () => {
    expect(dueDateFor("evening", at(18)).getTime()).toBe(at(23, 59).getTime());
  });
  it("evening late at night gives at least 3 hours", () => {
    expect(dueDateFor("evening", at(22)).getTime()).toBe(at(1, 0, 6).getTime());
  });
});

describe("checkout", () => {
  it("creates a loan with a due date and no renewals", () => {
    const l = borrow("hour", at(10));
    expect(l).toMatchObject({ workSlug: "queenpin", renewals: 0, returnedAt: null, dueAt: at(11).toISOString() });
  });
  it("allows only one active loan per work", () => {
    const l = borrow("hour", at(10));
    expect(() => borrow("hour", at(10, 30), [l])).toThrow(CheckoutError);
    // after it expires, borrowing again is fine
    expect(borrow("hour", at(11, 1), [l]).id).toBe("L1");
  });
  it("rejects unknown periods", () => {
    expect(() => checkout({ loans: [], workSlug: "x", period: "year" as never, now: at(1), id: "z" })).toThrow();
  });
});

describe("status & expiry", () => {
  it("active → due-soon → expired", () => {
    const l = borrow("3days", at(10));
    expect(loanStatus(l, at(12))).toBe("active");
    expect(loanStatus(l, at(9, 30, 8))).toBe("due-soon");
    expect(loanStatus(l, at(10, 0, 8))).toBe("expired");
    expect(activeLoanFor([l], "queenpin", at(10, 0, 8))).toBeNull();
  });
  it("settleExpired returns expired books to the shelf at their due time", () => {
    const l = borrow("hour", at(10));
    const { loans, changed } = settleExpired([l], at(12));
    expect(changed).toHaveLength(1);
    expect(loans[0].returnedAt).toBe(l.dueAt);
    expect(loanStatus(loans[0], at(12))).toBe("returned");
    expect(settleExpired([l], at(10, 30)).changed).toHaveLength(0);
  });
  it("return early", () => {
    const l = returnLoan(borrow("2weeks", at(10)), at(11));
    expect(loanStatus(l, at(11))).toBe("returned");
  });
  it("timeUntilDue", () => {
    const l = borrow("3days", at(10));
    expect(timeUntilDue(l, at(10, 30, 7))).toBe("23 h 30 min");
    expect(timeUntilDue(l, at(10))).toBe("3 days");
    expect(timeUntilDue(l, at(11, 0, 9))).toBe("due now");
  });
});

describe("renewals", () => {
  it("extends from the due date when renewed early", () => {
    const l = renewLoan(borrow("hour", at(10)), "guest", at(10, 30));
    expect(l.dueAt).toBe(at(12).toISOString());
    expect(l.renewals).toBe(1);
  });
  it("guests may renew up to the limit, owner unlimited", () => {
    let l = borrow("hour", at(10));
    for (let i = 0; i < MAX_GUEST_RENEWALS; i++) l = renewLoan(l, "guest", at(10, 10));
    expect(canRenew(l, "guest", at(10, 10)).ok).toBe(false);
    expect(() => renewLoan(l, "guest", at(10, 10))).toThrow(/limit/);
    expect(renewLoan(l, "owner", at(10, 10)).renewals).toBe(MAX_GUEST_RENEWALS + 1);
  });
  it("cannot renew an expired or returned loan", () => {
    const l = borrow("hour", at(10));
    expect(canRenew(l, "guest", at(12)).ok).toBe(false);
    expect(canRenew(returnLoan(l, at(10, 5)), "owner", at(10, 6)).ok).toBe(false);
  });
});
