import type { Highlight, Loan, ReadingSession } from "../store/types";

export const MIN_STREAK_SECONDS = 60;

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Active seconds per work. */
export function secondsPerWork(sessions: ReadingSession[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions) out[s.workSlug] = (out[s.workSlug] ?? 0) + s.activeSeconds;
  return out;
}

/** Active seconds per local calendar day. */
export function secondsPerDay(sessions: ReadingSession[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions) {
    const k = dayKey(new Date(s.at));
    out[k] = (out[k] ?? 0) + s.activeSeconds;
  }
  return out;
}

/** Reading streaks: a day counts with ≥ 60 s of active reading. The current streak survives until the end of today. */
export function streaks(sessions: ReadingSession[], now: Date): { current: number; longest: number; readToday: boolean } {
  const perDay = secondsPerDay(sessions);
  const days = new Set(Object.keys(perDay).filter((k) => perDay[k] >= MIN_STREAK_SECONDS));
  const step = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const today = step(now, 0);
  const readToday = days.has(dayKey(today));
  let current = 0;
  for (let d = readToday ? today : step(today, -1); days.has(dayKey(d)); d = step(d, -1)) current++;
  let longest = 0;
  for (const k of days) {
    const [y, m, dd] = k.split("-").map(Number);
    const d = new Date(y, m - 1, dd);
    if (days.has(dayKey(step(d, -1)))) continue; // not a run start
    let run = 0;
    for (let x = d; days.has(dayKey(x)); x = step(x, 1)) run++;
    longest = Math.max(longest, run);
  }
  return { current, longest, readToday };
}

export function formatHours(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

export interface ExportContext {
  readerName: string;
  now: Date;
  /** manuscriptKey → { title, edition, chapterTitles } */
  manuscripts: Record<string, { title: string; edition: string; chapterTitles: Record<number, string> }>;
}

/** Notes & highlights as Markdown, grouped by book then chapter, in reading order. */
export function notesToMarkdown(highlights: Highlight[], ctx: ExportContext): string {
  const date = ctx.now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const lines = [`# Reading notes — The Sojourner Library`, "", `_Exported ${date} · ${ctx.readerName}_`, ""];
  if (highlights.length === 0) return [...lines, "_No highlights or notes yet._", ""].join("\n");
  const byKey = new Map<string, Highlight[]>();
  for (const h of highlights) byKey.set(h.manuscriptKey, [...(byKey.get(h.manuscriptKey) ?? []), h]);
  const keys = [...byKey.keys()].sort((a, b) => (ctx.manuscripts[a]?.title ?? a).localeCompare(ctx.manuscripts[b]?.title ?? b));
  for (const key of keys) {
    const m = ctx.manuscripts[key];
    lines.push(`## ${m?.title ?? key} — Itumeleng Ntseng`, "", `_${m?.edition ?? ""}_`.replace(/^__$/, ""), "");
    const hs = byKey.get(key)!.sort((a, b) => a.chapterIndex - b.chapterIndex || a.startWord - b.startWord);
    let ch = -1;
    for (const h of hs) {
      if (h.chapterIndex !== ch) {
        ch = h.chapterIndex;
        lines.push(`### ${m?.chapterTitles[ch] ?? `Chapter ${ch + 1}`}`, "");
      }
      lines.push(...h.text.split(/\r?\n/).map((l) => `> ${l}`), "");
      if (h.note) lines.push(h.note, "");
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Loans newest first. */
export function loanHistory(loans: Loan[]): Loan[] {
  return [...loans].sort((a, b) => b.borrowedAt.localeCompare(a.borrowedAt));
}
