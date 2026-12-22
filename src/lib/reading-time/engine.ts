import type { SessionSample } from "./speed";

export interface ChapterStat { index: number; title: string; wordCount: number }
export interface Position { chapterIndex: number; wordOffset: number }

export const DEFAULT_DAILY_MINUTES = 30;
const DAY_MS = 86_400_000;

export function totalWords(chapters: ChapterStat[]): number {
  return chapters.reduce((n, c) => n + c.wordCount, 0);
}

/** Absolute word index (0-based) of a position within the whole manuscript. */
export function absoluteWord(chapters: ChapterStat[], pos: Position): number {
  let n = 0;
  for (const c of chapters) {
    if (c.index === pos.chapterIndex) return n + clamp(pos.wordOffset, 0, c.wordCount);
    n += c.wordCount;
  }
  return n;
}

export function positionFromAbsolute(chapters: ChapterStat[], abs: number): Position {
  let n = 0;
  for (const c of chapters) {
    if (abs < n + c.wordCount) return { chapterIndex: c.index, wordOffset: Math.max(0, abs - n) };
    n += c.wordCount;
  }
  const last = chapters[chapters.length - 1];
  return last ? { chapterIndex: last.index, wordOffset: last.wordCount } : { chapterIndex: 0, wordOffset: 0 };
}

export function remainingWords(chapters: ChapterStat[], pos?: Position | null): number {
  const total = totalWords(chapters);
  return pos ? Math.max(0, total - absoluteWord(chapters, pos)) : total;
}

export function chapterRemainingWords(chapters: ChapterStat[], pos: Position): number {
  const c = chapters.find((x) => x.index === pos.chapterIndex);
  return c ? Math.max(0, c.wordCount - clamp(pos.wordOffset, 0, c.wordCount)) : 0;
}

export function percentRead(chapters: ChapterStat[], pos?: Position | null): number {
  const total = totalWords(chapters);
  return total && pos ? Math.min(100, Math.round((absoluteWord(chapters, pos) / total) * 100)) : 0;
}

/** Minutes needed for `words` at `wpm`. */
export function minutesFor(words: number, wpm: number): number {
  return wpm > 0 ? words / wpm : Infinity;
}

/** Calendar days from `now` through `deadline` inclusive (today counts). 0 if the deadline has passed. */
export function readingDaysUntil(now: Date, deadline: Date): number {
  const a = startOfDay(now).getTime();
  const b = startOfDay(deadline).getTime();
  if (b < a) return 0;
  return Math.round((b - a) / DAY_MS) + 1;
}

/** Average active minutes per day over the last `windowDays`, from the first reading day in that window. */
export function typicalDailyMinutes(sessions: SessionSample[], now: Date, windowDays = 14): number {
  const since = startOfDay(new Date(now.getTime() - (windowDays - 1) * DAY_MS)).getTime();
  const recent = sessions.filter((s) => Date.parse(s.at) >= since && Date.parse(s.at) <= now.getTime());
  if (recent.length === 0) return DEFAULT_DAILY_MINUTES;
  const first = Math.min(...recent.map((s) => Date.parse(s.at)));
  const days = readingDaysUntil(new Date(first), now);
  const minutes = recent.reduce((n, s) => n + s.activeSeconds / 60, 0);
  return Math.max(1, Math.round(minutes / Math.max(1, days)));
}

export interface ByDateAnswer {
  possible: boolean;
  daysAvailable: number;
  totalMinutes: number;
  requiredMinutesPerDay: number;
  typicalMinutesPerDay: number;
  /** Fits within the reader's typical daily reading. */
  comfortable: boolean;
}

export function canFinishBy(o: {
  words: number; wpm: number; now: Date; deadline: Date; typicalMinutesPerDay: number;
}): ByDateAnswer {
  const totalMinutes = minutesFor(o.words, o.wpm);
  const daysAvailable = readingDaysUntil(o.now, o.deadline);
  if (o.words === 0)
    return { possible: true, daysAvailable, totalMinutes: 0, requiredMinutesPerDay: 0, typicalMinutesPerDay: o.typicalMinutesPerDay, comfortable: true };
  const required = daysAvailable > 0 ? totalMinutes / daysAvailable : Infinity;
  // Today only has the hours left before midnight.
  const minutesLeftToday = (startOfDay(new Date(o.now.getTime() + DAY_MS)).getTime() - o.now.getTime()) / 60_000;
  const possible = daysAvailable > 1 ? required <= 16 * 60 : daysAvailable === 1 && totalMinutes <= minutesLeftToday;
  return {
    possible,
    daysAvailable,
    totalMinutes,
    requiredMinutesPerDay: required,
    typicalMinutesPerDay: o.typicalMinutesPerDay,
    comfortable: possible && required <= o.typicalMinutesPerDay,
  };
}

export function minutesPerDayFor(words: number, wpm: number, days: number): number {
  return days > 0 ? minutesFor(words, wpm) / days : Infinity;
}

/** Date you'd finish reading `minutesPerDay` each day, starting today. */
export function finishDateAt(words: number, wpm: number, minutesPerDay: number, now: Date): Date {
  const days = Math.max(1, Math.ceil(minutesFor(words, wpm) / minutesPerDay));
  return startOfDay(new Date(startOfDay(now).getTime() + (days - 1) * DAY_MS + DAY_MS / 2));
}

export function formatMinutes(min: number): string {
  if (!Number.isFinite(min)) return "—";
  if (min < 1) return "under a minute";
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}
