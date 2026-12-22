export type LoanPeriod = "hour" | "evening" | "3days" | "2weeks";
export type Role = "owner" | "guest";

export interface Loan {
  id: string;
  workSlug: string;
  period: LoanPeriod;
  borrowedAt: string;
  dueAt: string;
  returnedAt: string | null;
  renewals: number;
}

export type LoanStatus = "active" | "due-soon" | "expired" | "returned";

const H = 3_600_000;
export const MAX_GUEST_RENEWALS = 3;
export const EVENING_MIN_MS = 3 * H;

export const PERIODS: { id: LoanPeriod; label: string; hint: string; renewMs: number }[] = [
  { id: "hour", label: "One hour", hint: "A short sitting", renewMs: H },
  { id: "evening", label: "This evening", hint: "Until midnight", renewMs: 3 * H },
  { id: "3days", label: "Three days", hint: "A long weekend", renewMs: 72 * H },
  { id: "2weeks", label: "Two weeks", hint: "The full loan", renewMs: 14 * 24 * H },
];

export function periodInfo(p: LoanPeriod) {
  const info = PERIODS.find((x) => x.id === p);
  if (!info) throw new Error(`Unknown loan period: ${p}`);
  return info;
}

/** Due date for a new loan taken at `from` (local time). */
export function dueDateFor(period: LoanPeriod, from: Date): Date {
  switch (period) {
    case "hour":
      return new Date(from.getTime() + H);
    case "evening": {
      const tonight = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 23, 59, 0, 0);
      const min = new Date(from.getTime() + EVENING_MIN_MS);
      return tonight.getTime() >= min.getTime() ? tonight : min;
    }
    case "3days":
      return new Date(from.getTime() + 72 * H);
    case "2weeks":
      return new Date(from.getTime() + 14 * 24 * H);
  }
}

export function loanStatus(loan: Loan, now: Date): LoanStatus {
  if (loan.returnedAt) return "returned";
  const due = Date.parse(loan.dueAt);
  if (now.getTime() >= due) return "expired";
  const length = due - Date.parse(loan.borrowedAt);
  const soon = Math.min(H, length * 0.25);
  return due - now.getTime() <= soon ? "due-soon" : "active";
}

export function isOnLoan(loan: Loan, now: Date): boolean {
  const s = loanStatus(loan, now);
  return s === "active" || s === "due-soon";
}

export function activeLoanFor(loans: Loan[], workSlug: string, now: Date): Loan | null {
  return loans.find((l) => l.workSlug === workSlug && isOnLoan(l, now)) ?? null;
}

export class CheckoutError extends Error {}

export function checkout(o: { loans: Loan[]; workSlug: string; period: LoanPeriod; now: Date; id: string }): Loan {
  periodInfo(o.period);
  if (activeLoanFor(o.loans, o.workSlug, o.now)) throw new CheckoutError("You already have this book on loan.");
  return {
    id: o.id,
    workSlug: o.workSlug,
    period: o.period,
    borrowedAt: o.now.toISOString(),
    dueAt: dueDateFor(o.period, o.now).toISOString(),
    returnedAt: null,
    renewals: 0,
  };
}

export function canRenew(loan: Loan, role: Role, now: Date): { ok: true } | { ok: false; reason: string } {
  if (!isOnLoan(loan, now)) return { ok: false, reason: "This loan has ended — borrow the book again from the shelf." };
  if (role !== "owner" && loan.renewals >= MAX_GUEST_RENEWALS)
    return { ok: false, reason: `Renewal limit reached (${MAX_GUEST_RENEWALS}).` };
  return { ok: true };
}

export function renewLoan(loan: Loan, role: Role, now: Date): Loan {
  const r = canRenew(loan, role, now);
  if (!r.ok) throw new CheckoutError(r.reason);
  const base = Math.max(now.getTime(), Date.parse(loan.dueAt));
  return { ...loan, dueAt: new Date(base + periodInfo(loan.period).renewMs).toISOString(), renewals: loan.renewals + 1 };
}

export function returnLoan(loan: Loan, now: Date): Loan {
  if (loan.returnedAt) return loan;
  return { ...loan, returnedAt: now.toISOString() };
}

/** Expired loans go back to the shelf: they are closed at their due time. */
export function settleExpired(loans: Loan[], now: Date): { loans: Loan[]; changed: Loan[] } {
  const changed: Loan[] = [];
  const out = loans.map((l) => {
    if (!l.returnedAt && loanStatus(l, now) === "expired") {
      const c = { ...l, returnedAt: l.dueAt };
      changed.push(c);
      return c;
    }
    return l;
  });
  return { loans: out, changed };
}

export function timeUntilDue(loan: Loan, now: Date): string {
  const ms = Date.parse(loan.dueAt) - now.getTime();
  if (ms <= 0) return "due now";
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ${min % 60} min`;
  return `${Math.round(h / 24)} days`;
}
