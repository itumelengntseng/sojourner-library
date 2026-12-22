"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseBrowser } from "../supabase/client";
import type { Bookmark, Highlight, LibraryStore, Loan, ReadingSession } from "./types";

/* Row <-> model mapping. Every query is also constrained by RLS (user_id = auth.uid()). */
type LoanRow = { id: string; work_slug: string; period: Loan["period"]; borrowed_at: string; due_at: string; returned_at: string | null; renewals: number };
type BookmarkRow = { manuscript_key: string; work_slug: string; chapter_index: number; word_offset: number; updated_at: string };
type SessionRow = { id: string; manuscript_key: string; work_slug: string; started_at: string; active_seconds: number; words_read: number };
type HighlightRow = { id: string; manuscript_key: string; work_slug: string; chapter_index: number; start_word: number; end_word: number; text: string; note: string | null; color: Highlight["color"]; created_at: string };

export const toLoan = (r: LoanRow): Loan => ({ id: r.id, workSlug: r.work_slug, period: r.period, borrowedAt: r.borrowed_at, dueAt: r.due_at, returnedAt: r.returned_at, renewals: r.renewals });
export const toBookmark = (r: BookmarkRow): Bookmark => ({ manuscriptKey: r.manuscript_key, workSlug: r.work_slug, chapterIndex: r.chapter_index, wordOffset: r.word_offset, updatedAt: r.updated_at });
export const toSession = (r: SessionRow): ReadingSession => ({ id: r.id, manuscriptKey: r.manuscript_key, workSlug: r.work_slug, at: r.started_at, activeSeconds: r.active_seconds, wordsRead: r.words_read });
export const toHighlight = (r: HighlightRow): Highlight => ({ id: r.id, manuscriptKey: r.manuscript_key, workSlug: r.work_slug, chapterIndex: r.chapter_index, startWord: r.start_word, endWord: r.end_word, text: r.text, note: r.note, color: r.color, createdAt: r.created_at });

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export class SupabaseStore implements LibraryStore {
  readonly kind = "supabase" as const;
  private sb: SupabaseClient;
  constructor(private readonly userId: string, client?: SupabaseClient) {
    this.sb = client ?? (supabaseBrowser() as unknown as SupabaseClient);
  }

  async listLoans() {
    return check<LoanRow[]>(await this.sb.from("loans").select("*").order("borrowed_at", { ascending: false })).map(toLoan);
  }
  async saveLoan(l: Loan) {
    check(await this.sb.from("loans").upsert({ id: l.id, user_id: this.userId, work_slug: l.workSlug, period: l.period, borrowed_at: l.borrowedAt, due_at: l.dueAt, returned_at: l.returnedAt, renewals: l.renewals }));
  }
  async listBookmarks() {
    return check<BookmarkRow[]>(await this.sb.from("bookmarks").select("*")).map(toBookmark);
  }
  async getBookmark(key: string) {
    const r = check<BookmarkRow | null>(await this.sb.from("bookmarks").select("*").eq("manuscript_key", key).maybeSingle());
    return r ? toBookmark(r) : null;
  }
  async saveBookmark(b: Bookmark) {
    check(await this.sb.from("bookmarks").upsert({ user_id: this.userId, manuscript_key: b.manuscriptKey, work_slug: b.workSlug, chapter_index: b.chapterIndex, word_offset: b.wordOffset, updated_at: b.updatedAt }, { onConflict: "user_id,manuscript_key" }));
  }
  async listSessions() {
    return check<SessionRow[]>(await this.sb.from("reading_sessions").select("*").order("started_at", { ascending: false }).limit(2000)).map(toSession);
  }
  async addSession(s: ReadingSession) {
    check(await this.sb.from("reading_sessions").upsert({ id: s.id, user_id: this.userId, manuscript_key: s.manuscriptKey, work_slug: s.workSlug, started_at: s.at, active_seconds: s.activeSeconds, words_read: s.wordsRead }));
  }
  async listHighlights(key?: string) {
    let q = this.sb.from("highlights").select("*");
    if (key) q = q.eq("manuscript_key", key);
    return check<HighlightRow[]>(await q.order("created_at")).map(toHighlight);
  }
  async saveHighlight(h: Highlight) {
    check(await this.sb.from("highlights").upsert({ id: h.id, user_id: this.userId, manuscript_key: h.manuscriptKey, work_slug: h.workSlug, chapter_index: h.chapterIndex, start_word: h.startWord, end_word: h.endWord, text: h.text, note: h.note, color: h.color, created_at: h.createdAt }));
  }
  async deleteHighlight(id: string) {
    check(await this.sb.from("highlights").delete().eq("id", id));
  }
}
