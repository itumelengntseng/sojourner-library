// Builds what the librarian needs to answer questions about one book.
import { DUE_QUESTION, hasNotes, hasNotesWhere, hasReadSoFar, NOTES_QUESTION, NOTES_WHERE_QUESTION, READ_SO_FAR_QUESTION, SERIES_QUESTION, NEXT_IN_SERIES_QUESTION, type DueAnswer, type ReaderContext, type SeriesFacts } from "./engine/ask";
import { MAX_RENEWALS, type Loan, type LoanPeriod } from "./engine/checkout";
import { finishBeforeDue, renewFinish, slipFor } from "./loanDesk";
import { locateBookmark, type ChapterLengths } from "./reader";

export interface LibrarianFacts {
  wpm: number;
  totalWords: number;
  wordsRead: number;
  chapterWordsRemaining: number;
  chapterPosition: number;
  usualMinutesPerDay: number;
  /** C177: own reading time in this book (ms), when kept. */
  readMs?: number;
  /** L13: the work's series (two or more works), for "how long to finish the series?". */
  series?: SeriesFacts;
  /** L25: the reader's open loan of this work; null when it isn't out to them, absent where the loan isn't known. */
  loan?: Loan | null;
}

/** L26: the reading room's open loan as the librarian needs it; undefined where the room doesn't know it (the proof copy). */
export function roomLoan(d: { loanId: string; dueAt: number; period?: LoanPeriod; renewalsLeft?: number; borrowedAt?: number }): Loan | undefined {
  if (!d.loanId || !(d.dueAt > 0) || !d.period) return undefined;
  return { id: d.loanId, workId: "", readerId: "", period: d.period, borrowedAt: d.borrowedAt ?? 0, dueAt: d.dueAt, returnedAt: null,
    renewals: MAX_RENEWALS - (d.renewalsLeft ?? MAX_RENEWALS), bookmark: { chapterIndex: 0, wordOffset: 0 } };
}

/** L25: the slip's verdict (L19) and the desk's renewal line (L23) as they stand at `now`; null once the loan is over. */
export function dueAnswer(f: Pick<LibrarianFacts, "wpm" | "totalWords" | "wordsRead" | "usualMinutesPerDay">, loan: Loan, now: number): DueAnswer | null {
  if (loan.returnedAt !== null || loan.dueAt <= now) return null;
  const a = { remainingWords: Math.max(0, f.totalWords - f.wordsRead), wpm: f.wpm, now, usualMinutesPerDay: f.usualMinutesPerDay };
  const v = finishBeforeDue({ ...a, dueAt: loan.dueAt, renewalsLeft: slipFor(loan, now).renewalsLeft });
  return { fits: v?.fits ?? true, withinDay: v?.days === null, line: v?.line ?? null, renew: renewFinish(loan, a)?.line ?? null };
}

/** L13: words in a series and how many the reader has read — a finished work counts whole, others to their bookmark. */
export function seriesFacts(name: string, works: { words: number; bookmarkOffset: number; finished: boolean }[]): SeriesFacts {
  return {
    name, works: works.length,
    totalWords: works.reduce((s, w) => s + Math.max(0, w.words), 0),
    wordsRead: works.reduce((s, w) => s + (w.finished ? Math.max(0, w.words) : Math.min(Math.max(0, w.bookmarkOffset), Math.max(0, w.words))), 0),
  };
}

export function librarianFacts(a: {
  chapters: ChapterLengths[];
  bookmarkOffset: number;
  wpm: number;
  usualMinutesPerDay: number;
  readMs?: number;
  series?: SeriesFacts;
  loan?: Loan | null;
}): LibrarianFacts {
  const totalWords = a.chapters.reduce((s, c) => s + c.words, 0);
  const wordsRead = Math.min(Math.max(0, a.bookmarkOffset), totalWords);
  const at = locateBookmark(a.chapters, wordsRead);
  const chapter = a.chapters.find((c) => c.position === at.position);
  return {
    wpm: a.wpm,
    totalWords,
    wordsRead,
    chapterWordsRemaining: Math.max(0, (chapter?.words ?? 0) - at.wordsIntoChapter),
    chapterPosition: at.position,
    usualMinutesPerDay: a.usualMinutesPerDay,
    ...(a.readMs !== undefined ? { readMs: a.readMs } : {}),
    ...(a.series ? { series: a.series } : {}),
    ...(a.loan !== undefined ? { loan: a.loan } : {}),
  };
}

export function toReaderContext(f: LibrarianFacts, now: Date): ReaderContext {
  return {
    wpm: f.wpm, totalWords: f.totalWords, wordsRead: f.wordsRead,
    chapterWordsRemaining: f.chapterWordsRemaining, usualMinutesPerDay: f.usualMinutesPerDay, now, readMs: f.readMs, series: f.series,
    ...(f.loan !== undefined ? { due: f.loan && dueAnswer(f, f.loan, now.getTime()) } : {}),
  };
}

export const SUGGESTED_QUESTIONS = [
  "How long to finish?",
  "Can I finish by Friday?",
  "How much a day to finish in 2 weeks?",
  "Time left in this chapter?",
];

/** C69: once the reader has a bookmark, the desk also offers the remaining-time question for the whole book. */
export const BOOK_LEFT_QUESTION = "How long is left in this book?";

/** C177: once the reader has time in this book, the desk offers to tell them how much. */
export { DUE_QUESTION, NOTES_QUESTION, NOTES_WHERE_QUESTION, READ_SO_FAR_QUESTION, SERIES_QUESTION, NEXT_IN_SERIES_QUESTION };

/** C185: `annotations` (own counts in this book) adds the notes question once there is one. */
/** C200: `where` (chapters holding own notes) adds "Where are my notes?" once there are two or more. */
export function suggestedQuestions(f: Pick<LibrarianFacts, "wordsRead" | "totalWords"> & { readMs?: number; series?: SeriesFacts; loan?: Loan | null }, annotations?: { notes: number; highlights: number }, where?: string[]): string[] {
  const placed = f.wordsRead > 0 && f.wordsRead < f.totalWords;
  const base = placed ? [BOOK_LEFT_QUESTION, ...SUGGESTED_QUESTIONS] : [...SUGGESTED_QUESTIONS];
  // L25: on loan, with something left to read
  const onLoan = f.loan && f.wordsRead < f.totalWords ? [DUE_QUESTION] : [];
  return [...base, ...onLoan, ...(hasReadSoFar(f.readMs) ? [READ_SO_FAR_QUESTION] : []), ...(hasNotes(annotations) ? [NOTES_QUESTION] : []), ...(hasNotes(annotations) && hasNotesWhere(where) ? [NOTES_WHERE_QUESTION] : []), ...(f.series ? [SERIES_QUESTION] : []), ...(f.series && f.series.next !== undefined ? [NEXT_IN_SERIES_QUESTION] : [])];
}
