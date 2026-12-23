import "server-only";
// C74/C77/C78: "About N min left in this book" for each of the reader's open loans, keyed by slug.
import { bookLeftLine, finishBeforeDue, type OnLoan } from "./loanDesk";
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
  const out: Record<string, string> = {};
  for (const l of loans) {
    const f = finishBeforeDue({ remainingWords: Math.max(0, (words[l.slug] ?? 0) - Math.max(0, l.bookmark)), wpm, now, dueAt: l.dueAt, usualMinutesPerDay, renewalsLeft: l.renewalsLeft ?? 1 });
    if (f) out[l.slug] = f.line;
  }
  return out;
}

/** Mid-sentence form: "about 25 min left in this book" / "at the end of this book". */
export function inline(line: string): string {
  return line.charAt(0).toLowerCase() + line.slice(1);
}
