// The reading ledger: history, hours per book, streaks and a notes export.
import { MAX_RENEWALS, type Loan } from "./engine/checkout";
import type { SessionStats } from "./engine/readingTime";

/** Decision: days roll over at midnight South African time (UTC+2, no daylight saving). */
const SAST_OFFSET_MS = 2 * 3600_000;
const DAY = 86_400_000;

export const dayKey = (ms: number) => Math.floor((ms + SAST_OFFSET_MS) / DAY);

export interface WorkSession extends SessionStats {
  workKey: string; // slug (preview) or work id (library)
  chapterKey?: string; // chapter position (preview) or chapter id (library)
}

export interface WorkHours {
  workKey: string;
  activeMs: number;
  wordsRead: number;
  sessions: number;
  lastRead: number;
  /** End of the reader's earliest session in this book (C85). */
  firstRead?: number;
  /** When the reader reached the end of the last chapter, if they have. */
  finishedAt?: number;
}

export function hoursByWork(sessions: WorkSession[]): WorkHours[] {
  const map = new Map<string, WorkHours>();
  for (const s of sessions) {
    const h = map.get(s.workKey) ?? { workKey: s.workKey, activeMs: 0, wordsRead: 0, sessions: 0, lastRead: 0 };
    h.activeMs += s.activeMs;
    h.wordsRead += s.wordsRead;
    h.sessions += 1;
    h.lastRead = Math.max(h.lastRead, s.endedAt);
    h.firstRead = Math.min(h.firstRead ?? s.endedAt, s.endedAt);
    map.set(s.workKey, h);
  }
  return [...map.values()].sort((a, b) => b.lastRead - a.lastRead);
}

/** A book counts as finished once the words read in its last chapter reach this share of it. */
export const FINISH_SHARE = 0.9;

/** When the reader finished: the session in which their reading of the last chapter reached FINISH_SHARE. */
export function finishedAt(sessions: WorkSession[], last: { key: string; words: number } | undefined): number | undefined {
  if (!last || last.words <= 0) return undefined;
  let read = 0;
  for (const s of sessions.filter((x) => x.chapterKey === last.key).sort((a, b) => a.endedAt - b.endedAt)) {
    read += s.wordsRead;
    if (read >= last.words * FINISH_SHARE) return s.endedAt;
  }
  return undefined;
}

/** Keys of the chapters the reader has read through (same 90% rule as the finish stamp). */
export function chaptersRead(sessions: WorkSession[], chapters: { key: string; words: number }[]): string[] {
  return chapters.filter((c) => finishedAt(sessions, c) !== undefined).map((c) => c.key);
}

/** Adds the finished stamp to each book's hours. `lastChapters` maps workKey → its last chapter. */
export function withFinished(hours: WorkHours[], sessions: WorkSession[], lastChapters: Record<string, { key: string; words: number }>): WorkHours[] {
  return hours.map((h) => {
    const at = finishedAt(sessions.filter((s) => s.workKey === h.workKey), lastChapters[h.workKey]);
    return at === undefined ? h : { ...h, finishedAt: at };
  });
}

/** "3 h 20 min", "12 min", "under a minute". */
/** C41: the books the reader has finished, newest finish first. */
export function finishedBooks(hours: WorkHours[]): { workKey: string; finishedAt: number; firstRead?: number }[] {
  return hours.flatMap((h) => (h.finishedAt !== undefined
    ? [{ workKey: h.workKey, finishedAt: h.finishedAt, ...(h.firstRead !== undefined ? { firstRead: h.firstRead } : {}) }]
    : []))
    .sort((a, b) => b.finishedAt - a.finishedAt);
}

/**
 * C85: how long a finished book took, counted in SA calendar days from the reader's first session in it
 * to the session that finished it — "in a day" when both fall on one day, else "over 9 days".
 */
export function finishSpan(firstRead: number | undefined, finished: number): string | null {
  if (firstRead === undefined || !Number.isFinite(firstRead) || !Number.isFinite(finished)) return null;
  const days = dayKey(finished) - dayKey(Math.min(firstRead, finished)) + 1;
  return days <= 1 ? "in a day" : `over ${days} days`;
}

export function formatHours(ms: number): string {
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "under a minute";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export interface MonthRow {
  key: string; // "2026-11"
  short: string; // "Nov"
  long: string; // "November 2026"
  activeMs: number;
  wordsRead: number;
}

/** Minutes read per calendar month (SA time) for the last `count` months, oldest first, empty months included. */
export function byMonth(sessions: SessionStats[], now: number, count = 12): MonthRow[] {
  const ym = (ms: number) => {
    const d = new Date(ms + SAST_OFFSET_MS);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
  };
  const end = ym(now);
  const rows: MonthRow[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const t = end.y * 12 + end.m - i;
    const y = Math.floor(t / 12);
    const m = t % 12;
    const mid = Date.UTC(y, m, 15);
    rows.push({
      key: `${y}-${String(m + 1).padStart(2, "0")}`,
      short: new Date(mid).toLocaleDateString("en-ZA", { month: "short", timeZone: "UTC" }).replace(".", ""),
      long: new Date(mid).toLocaleDateString("en-ZA", { month: "long", year: "numeric", timeZone: "UTC" }),
      activeMs: 0,
      wordsRead: 0,
    });
  }
  const index = new Map(rows.map((r, i) => [r.key, i]));
  for (const s of sessions) {
    const { y, m } = ym(s.endedAt);
    const i = index.get(`${y}-${String(m + 1).padStart(2, "0")}`);
    if (i !== undefined) {
      rows[i].activeMs += s.activeMs;
      rows[i].wordsRead += s.wordsRead;
    }
  }
  return rows;
}

/** What a month's bar says aloud: "June 2026: 1 h 5 min · 12 400 words" or "June 2026: no reading". */
export function monthLabel(m: MonthRow): string {
  if (m.activeMs <= 0 && m.wordsRead <= 0) return `${m.long}: no reading`;
  const words = `${m.wordsRead.toLocaleString("en-ZA").replace(/\s/g, "\u00a0")} word${m.wordsRead === 1 ? "" : "s"}`;
  return `${m.long}: ${formatHours(m.activeMs)} · ${words}`;
}

export const STREAK_MIN_MS = 60_000; // a day counts once you've read for a minute

export interface Streaks {
  current: number;
  longest: number;
  readToday: boolean;
  days: number; // distinct reading days
}

/** A streak survives until the end of the day after the last reading day. */
export function streaks(sessions: SessionStats[], now: number): Streaks {
  const perDay = new Map<number, number>();
  for (const s of sessions) perDay.set(dayKey(s.endedAt), (perDay.get(dayKey(s.endedAt)) ?? 0) + s.activeMs);
  const days = [...perDay.entries()].filter(([, ms]) => ms >= STREAK_MIN_MS).map(([d]) => d).sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] === days[i - 1] + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  const today = dayKey(now);
  const set = new Set(days);
  let current = 0;
  let d = set.has(today) ? today : today - 1;
  while (set.has(d)) { current++; d--; }
  return { current, longest, readToday: set.has(today), days: days.length };
}

export interface Week { ms: number; days: number }

/** C56: reading time in the last 7 SA days (today included) and on how many of them (a minute counts a day). */
export function thisWeek(sessions: SessionStats[], now: number): Week {
  const today = dayKey(now);
  const perDay = new Map<number, number>();
  for (const s of sessions) {
    const d = dayKey(s.endedAt);
    if (d > today || d <= today - 7) continue;
    perDay.set(d, (perDay.get(d) ?? 0) + s.activeMs);
  }
  const ms = [...perDay.values()].reduce((a, b) => a + b, 0);
  return { ms, days: [...perDay.values()].filter((v) => v >= STREAK_MIN_MS).length };
}

export interface HistoryRow {
  id: string;
  workKey: string;
  borrowedAt: number;
  endedAt: number | null; // returned (or expired) at
  open: boolean;
  renewals: number;
  /** C127: handed back by the reader before it was due (not settled by the desk on expiry). */
  onTime?: boolean;
}

/** C109: for an open loan, "2 renewals left" / "1 renewal left" / "No renewals left"; nothing for a closed one. */
export function renewalsLeftLine(row: Pick<HistoryRow, "open" | "renewals">): string {
  if (!row.open) return "";
  const left = Math.max(0, MAX_RENEWALS - row.renewals);
  return left === 0 ? "No renewals left" : `${left} renewal${left === 1 ? "" : "s"} left`;
}

/** C97: whether the reader finished the book during this loan (the finish falls between borrowing and its end). */
export function finishedDuring(row: HistoryRow, finishedAt: number | undefined, now: number): boolean {
  if (finishedAt === undefined || !Number.isFinite(finishedAt)) return false;
  return finishedAt >= row.borrowedAt && finishedAt <= (row.endedAt ?? now);
}

/** C46: the history shows the newest `limit` rows unless the reader asks for all of it. */
export const HISTORY_SHORT = 10;
export function historyPage<T>(rows: T[], showAll: boolean, limit = HISTORY_SHORT): { rows: T[]; hidden: number } {
  if (showAll || rows.length <= limit) return { rows, hidden: 0 };
  return { rows: rows.slice(0, limit), hidden: rows.length - limit };
}

export function loanHistory(loans: Loan[], now: number): HistoryRow[] {
  return [...loans]
    .sort((a, b) => b.borrowedAt - a.borrowedAt)
    .map((l) => {
      const ended = l.returnedAt ?? (l.dueAt <= now ? l.dueAt : null);
      return { id: l.id, workKey: l.workId, borrowedAt: l.borrowedAt, endedAt: ended, open: ended === null, renewals: l.renewals, onTime: l.returnedAt !== null && l.returnedAt < l.dueAt };
    });
}

// ── Notes export (Markdown) ────────────────────────────────────────────────

export interface ExportChapter {
  position: number;
  title: string;
  notes: { anchorText: string; body: string; createdAt: number }[];
  highlights: { text: string; colour: string; createdAt: number }[];
}

export interface ExportWork {
  title: string;
  author: string;
  chapters: ExportChapter[];
  /** C94: when the reader read it to the end (and their first session in it), from their own sessions. */
  finished?: FinishInfo;
  /** C236: still placeholder text — the file says so under the book's heading. */
  isPlaceholder?: boolean;
}

/** C236: the line under a placeholder book's heading in the notes file (the work page's own words). */
export const PLACEHOLDER_NOTE_LINE = "_Placeholder text — the manuscript has not arrived yet._";

export interface FinishInfo { at: number; firstRead?: number }

/** C94: "Finished 5 Nov 2026 · read over 9 days" — the line under a finished book's heading in the notes file. */
export function finishedNoteLine(f: FinishInfo): string {
  const span = finishSpan(f.firstRead, f.at);
  return `${finishedStamp(f.at)}${span ? ` · read ${span}` : ""}`;
}

const quote = (t: string) => t.split("\n").map((l) => `> ${l}`).join("\n");
const clip = (t: string, n = 160) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);

const AUTHOR = "Itumeleng Ntseng";
export const NOTES_HEADING = `Notes on the works of ${AUTHOR}`;

/** A chapter's heading in the notes file: its title, or "Chapter N" when it has none (C68). */
export function chapterHeading(c: { position: number; title: string }): string {
  const t = (c.title ?? "").replace(/\s+/g, " ").trim();
  return t || `Chapter ${c.position}`;
}

/** L17: the series line under the file's opening, and the empty-file line, when the file is one series' notes. */
export const seriesNotesLine = (series: string) => `Series: ${series} — every work in series order.`;
export const SERIES_NO_NOTES = "_No notes or highlights in this series yet._";

/** L17: "series-<name>" for the notes file's name ("sojourner-notes-series-local-qa-series-2026-12-23.md"). */
export function seriesFileKey(series: string): string {
  return `series-${series.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60)}`;
}

export function notesMarkdown(works: ExportWork[], exportedAt: number, readerName = "", series?: string): string {
  const when = new Date(exportedAt).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });
  // C68: the file opens with whose works these are and when it was made.
  const out = [`# ${NOTES_HEADING}`, ``, `From The Sojourner Library · ${readerName ? `${readerName} · ` : ""}Exported ${when}. Private to you.`, ``];
  if (series) out.push(seriesNotesLine(series), ``);
  const withContent = works.filter((w) => w.chapters.some((c) => c.notes.length || c.highlights.length));
  if (withContent.length === 0) out.push(series ? SERIES_NO_NOTES : "_No notes or highlights yet._", "");
  for (const w of withContent) {
    out.push(`## ${w.title}`, ``, `_by ${w.author.trim() || AUTHOR}_`, ``);
    if (w.isPlaceholder) out.push(PLACEHOLDER_NOTE_LINE, ``);
    if (w.finished && Number.isFinite(w.finished.at)) out.push(finishedNoteLine(w.finished), ``);
    for (const c of [...w.chapters].sort((a, b) => a.position - b.position)) {
      if (!c.notes.length && !c.highlights.length) continue;
      out.push(`### ${chapterHeading(c)}`, ``);
      const items = [
        ...c.highlights.map((h) => ({ at: h.createdAt, md: `${quote(h.text)}\n\n_highlight · ${h.colour}_` })),
        ...c.notes.map((n) => ({ at: n.createdAt, md: `${n.anchorText ? `${quote(clip(n.anchorText))}\n\n` : ""}**Note:** ${n.body}` })),
      ].sort((a, b) => a.at - b.at);
      for (const it of items) out.push(it.md, ``);
    }
  }
  return out.join("\n").trimEnd() + "\n";
}

/**
 * "sojourner-notes.md", or "sojourner-notes-<slug>.md" for one book (C29). With `at` (C81) the SA date of
 * the export is added — "sojourner-notes-<slug>-2026-11-07.md" — so repeat downloads don't overwrite each other.
 */
export function notesFilename(slug?: string, at?: number): string {
  const clean = (slug ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 80);
  const day = at === undefined || !Number.isFinite(at) ? "" : new Date(at).toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
  return ["sojourner-notes", clean, day].filter(Boolean).join("-") + ".md";
}

/** "Finished 5 Nov 2026" in SA time — the stamp used beside books read to the end (C71). */
export function finishedStamp(ms: number): string {
  return `Finished ${finishedDate(ms)}`;
}

/** "5 Nov 2026" in SA time. */
export function finishedDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });
}

/** C86: the work page's stamp — "You finished this · 5 Nov 2026 · read over 9 days" (span only when the first session is known). */
export function finishedStampLine(finished: number, firstRead?: number): string {
  const span = finishSpan(firstRead, finished);
  return `You finished this · ${finishedDate(finished)}${span ? ` · read ${span}` : ""}`;
}

/** Where the ledger's "Read to the end" shelf lives (C82; the shelf's heading carries id="finished"). */
export const FINISHED_SHELF = "/ledger#finished";

/** C152: "3 loans in the last 30 days · 2 handed back before they were due" (null when none in 30 days). */
export function historySummary(rows: Pick<HistoryRow, "borrowedAt" | "open" | "onTime">[], now: number): string | null {
  const recent = rows.filter((r) => r.borrowedAt <= now && now - r.borrowedAt < 30 * 86_400_000);
  if (!recent.length) return null;
  const back = recent.filter((r) => !r.open && r.onTime).length;
  return `${recent.length} loan${recent.length === 1 ? "" : "s"} in the last 30 days${back ? ` · ${back} handed back before ${back === 1 ? "it was" : "they were"} due` : ""}`;
}

/** C157: Hours per book order — "recent" (last read first, the default) or "most" (most time first, then most recent). */
export type HoursOrder = "recent" | "most";
export function parseHoursOrder(v: unknown): HoursOrder {
  return v === "most" ? "most" : "recent";
}
export function orderHours<T extends Pick<WorkHours, "activeMs" | "lastRead">>(hours: T[], order: HoursOrder): T[] {
  return [...hours].sort((a, b) => (order === "most" ? b.activeMs - a.activeMs || b.lastRead - a.lastRead : b.lastRead - a.lastRead));
}
/** The toggle's link, keeping the Borrowing history choice. */
export function hoursHref(order: HoursOrder, showAll: boolean): string {
  const q = [order === "most" ? "hours=most" : "", showAll ? "history=all" : ""].filter(Boolean).join("&");
  return `/ledger${q ? `?${q}` : ""}#hours`;
}

/** C158: the Borrowing history links, keeping the Hours per book order. */
export function historyHref(showAll: boolean, order: HoursOrder): string {
  const q = [order === "most" ? "hours=most" : "", showAll ? "history=all" : ""].filter(Boolean).join("&");
  return `/ledger${q ? `?${q}` : ""}#history`;
}

/** C160: a book's time as a share (4–100 %) of the most-read book's, for the Most hours bars. */
export function barShare(ms: number, hours: Pick<WorkHours, "activeMs">[]): number {
  const top = Math.max(0, ...hours.map((h) => h.activeMs));
  if (!(top > 0)) return 4;
  return Math.max(4, Math.round((Math.max(0, ms) / top) * 100));
}

/** C170/C171: "You've read for 45 min in this book" — own reading time (null when none). */
export function readForLine(ms: number | undefined): string | null {
  return ms && ms > 0 ? `You've read for ${formatHours(ms)} in this book` : null;
}

/** C176/C178: the reader's own reading time per work (workKey → ms) — the one source every "read for" line uses. */
export function readByWork(hours: Pick<WorkHours, "workKey" | "activeMs">[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const h of hours) if (h.activeMs > 0) out[h.workKey] = (out[h.workKey] ?? 0) + h.activeMs;
  return out;
}

/** C174: the reading room's end card — "You've spent 2 h 5 min reading this book" (own reading; null when none). */
export function spentLine(ms: number | undefined): string | null {
  return ms && ms > 0 ? `You've spent ${formatHours(ms)} reading this book` : null;
}
