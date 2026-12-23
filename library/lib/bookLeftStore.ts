import "server-only";
// C74/C77/C78: "About N min left in this book" for each of the reader's open loans, keyed by slug.
import { bookLeftLine, finishBeforeDue, renewFinish, type DueFinish, type OnLoan } from "./loanDesk";
import { MAX_RENEWALS } from "./engine/checkout";
import { myLoanWords, myOpenLoans } from "./loanStore";
import { myPace } from "./sessionStore";

/** Lines for the given open loans (or the reader's own open loans when none are passed). Own loans only. */
export async function myBookLeft(given?: OnLoan[]): Promise<Record<string, string>> {
  const [loans, pace] = await Promise.all([given ?? myOpenLoans(), myPace()]);
  const words = await myLoanWords(loans);
  const out: Record<string, string> = {};
  for (const l of loans) {
    const line = bookLeftLine(words[l.slug] ?? 0, l.bookmark, pace.wpm);
    if (line) out[l.slug] = line;
  }
  return out;
}

/**
 * L20: for each open loan, what finishing it before it's due asks at the reader's pace (L19's slip line),
 * keyed by slug. Own loans only; nothing for a loan at the end of its book.
 */
export async function myFinishBeforeDue(given?: OnLoan[], now: number = Date.now()): Promise<Record<string, string>> {
  const [loans, pace] = await Promise.all([given ?? myOpenLoans(), myPace()]);
  const words = await myLoanWords(loans);
  return finishLines(loans, words, pace.wpm, pace.minutesPerDay, now);
}

/** L20 (pure): the lines for the given loans, from each loan's book length and bookmark. */
export function finishLines(loans: OnLoan[], words: Record<string, number>, wpm: number, usualMinutesPerDay: number, now: number): Record<string, string> {
  return Object.fromEntries(Object.entries(finishVerdicts(loans, words, wpm, usualMinutesPerDay, now)).map(([k, f]) => [k, f.line]));
}

/** L21 (pure): the slip's whole verdict (L19) for each loan, keyed by slug; nothing at the end of a book. */
export function finishVerdicts(loans: OnLoan[], words: Record<string, number>, wpm: number, usualMinutesPerDay: number, now: number): Record<string, DueFinish & { renewalsLeft: number }> {
  const out: Record<string, DueFinish & { renewalsLeft: number }> = {};
  for (const l of loans) {
    const renewalsLeft = l.renewalsLeft ?? 1;
    const f = finishBeforeDue({ remainingWords: Math.max(0, (words[l.slug] ?? 0) - Math.max(0, l.bookmark)), wpm, now, dueAt: l.dueAt, usualMinutesPerDay, renewalsLeft });
    if (f) out[l.slug] = { ...f, renewalsLeft };
  }
  return out;
}

/** L21: the open loans that won't finish before they're due at the reader's usual pace (the slip's verdict), keyed by slug. Own loans only. */
export async function myWontFinish(given?: OnLoan[], now: number = Date.now()): Promise<Record<string, DueFinish & { renewalsLeft: number }>> {
  const [loans, pace] = await Promise.all([given ?? myOpenLoans(), myPace()]);
  const words = await myLoanWords(loans);
  return Object.fromEntries(Object.entries(finishVerdicts(loans, words, pace.wpm, pace.minutesPerDay, now)).filter(([, f]) => !f.fits));
}

/** Mid-sentence form: "about 25 min left in this book" / "at the end of this book". */
export function inline(line: string): string {
  return line.charAt(0).toLowerCase() + line.slice(1);
}

/** L24 (pure): for each loan that won't finish in time as it stands, what renewing would change (L23's line), keyed by slug. */
export function renewLines(loans: OnLoan[], words: Record<string, number>, wpm: number, usualMinutesPerDay: number, now: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of loans) {
    if (!l.period || l.renewalsLeft === undefined) continue;
    const r = renewFinish(
      { id: l.slug, workId: l.workKey, readerId: "", period: l.period, borrowedAt: l.borrowedAt ?? now, dueAt: l.dueAt, returnedAt: null, renewals: MAX_RENEWALS - l.renewalsLeft, bookmark: { chapterIndex: 0, wordOffset: l.bookmark } },
      { remainingWords: Math.max(0, (words[l.slug] ?? 0) - Math.max(0, l.bookmark)), wpm, now, usualMinutesPerDay },
    );
    if (r) out[l.slug] = r.line;
  }
  return out;
}

/** L24: the reader's own open loans' "what renewing would change" lines. */
export async function myRenewLines(given?: OnLoan[], now: number = Date.now()): Promise<Record<string, string>> {
  const [loans, pace] = await Promise.all([given ?? myOpenLoans(), myPace()]);
  const words = await myLoanWords(loans);
  return renewLines(loans, words, pace.wpm, pace.minutesPerDay, now);
}
