import { activeLoanFor, checkout, renewLoan, returnLoan, settleExpired, type LoanPeriod, type Role } from "../checkout/loans";
import type { LibraryStore, Loan } from "./types";

/** Tell every mounted loan view (front hall strip, detail desk, reader) that loans changed. */
function announce() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("sl:loans"));
}

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Loads loans and returns any expired ones to the shelf (persisting the change). */
export async function currentLoans(store: LibraryStore, now = new Date()): Promise<Loan[]> {
  const { loans, changed } = settleExpired(await store.listLoans(), now);
  for (const l of changed) await store.saveLoan(l);
  return loans;
}

export async function borrow(store: LibraryStore, workSlug: string, period: LoanPeriod, now = new Date()): Promise<Loan> {
  const loans = await currentLoans(store, now);
  const loan = checkout({ loans, workSlug, period, now, id: newId() });
  await store.saveLoan(loan);
  announce();
  return loan;
}

export async function renew(store: LibraryStore, workSlug: string, role: Role, now = new Date()): Promise<Loan> {
  const loan = activeLoanFor(await currentLoans(store, now), workSlug, now);
  if (!loan) throw new Error("No active loan to renew.");
  const next = renewLoan(loan, role, now);
  await store.saveLoan(next);
  announce();
  return next;
}

export async function giveBack(store: LibraryStore, workSlug: string, now = new Date()): Promise<void> {
  const loan = activeLoanFor(await currentLoans(store, now), workSlug, now);
  if (loan) await store.saveLoan(returnLoan(loan, now));
  announce();
}
