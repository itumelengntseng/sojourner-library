import type { Loan, LoanPeriod, Role } from "../checkout/loans";

export interface Bookmark {
  manuscriptKey: string;
  workSlug: string;
  chapterIndex: number;
  wordOffset: number;
  updatedAt: string;
}

export interface ReadingSession {
  id: string;
  manuscriptKey: string;
  workSlug: string;
  /** ISO start time */
  at: string;
  activeSeconds: number;
  wordsRead: number;
}

export type HighlightColor = "ochre" | "clay" | "sky";

export interface Highlight {
  id: string;
  manuscriptKey: string;
  workSlug: string;
  chapterIndex: number;
  startWord: number;
  endWord: number;
  text: string;
  note: string | null;
  color: HighlightColor;
  createdAt: string;
}

/** Persistence for one signed-in reader. Implementations must scope everything to that reader. */
export interface LibraryStore {
  readonly kind: "local" | "supabase";
  listLoans(): Promise<Loan[]>;
  saveLoan(loan: Loan): Promise<void>;
  listBookmarks(): Promise<Bookmark[]>;
  getBookmark(manuscriptKey: string): Promise<Bookmark | null>;
  saveBookmark(b: Bookmark): Promise<void>;
  listSessions(): Promise<ReadingSession[]>;
  addSession(s: ReadingSession): Promise<void>;
  listHighlights(manuscriptKey?: string): Promise<Highlight[]>;
  saveHighlight(h: Highlight): Promise<void>;
  deleteHighlight(id: string): Promise<void>;
}

export type { Loan, LoanPeriod, Role };
