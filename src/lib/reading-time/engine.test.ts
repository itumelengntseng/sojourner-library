import { describe, it, expect } from "vitest";
import { estimateWpm, isValidSession, DEFAULT_WPM, type SessionSample } from "./speed";
import { ActivityTimer } from "./activity";
import {
  absoluteWord, positionFromAbsolute, remainingWords, chapterRemainingWords, percentRead, minutesFor,
  canFinishBy, minutesPerDayFor, finishDateAt, readingDaysUntil, typicalDailyMinutes, formatMinutes,
} from "./engine";

const chapters = [
  { index: 0, title: "A", wordCount: 1000 },
  { index: 1, title: "B", wordCount: 2000 },
  { index: 2, title: "C", wordCount: 3000 },
];
const s = (minutes: number, words: number, at: string): SessionSample => ({ activeSeconds: minutes * 60, wordsRead: words, at });

describe("speed model", () => {
  it("starts at 230 wpm", () => {
    expect(estimateWpm([])).toEqual({ wpm: DEFAULT_WPM, sessionsUsed: 0, basis: "default" });
  });
  it("learns gradually from sessions (prior weight 10 min)", () => {
    const e = estimateWpm([s(10, 3000, "2026-11-01T10:00:00Z")]); // 300 wpm, 10 minutes
    expect(e.wpm).toBe(265); // (230*10 + 300*10) / 20
    expect(e.basis).toBe("learning");
  });
  it("converges to personal speed with more reading", () => {
    const many = Array.from({ length: 12 }, (_, i) => s(30, 30 * 320, `2026-10-${10 + i}T20:00:00Z`));
    const e = estimateWpm(many);
    expect(e.basis).toBe("personal");
    expect(e.wpm).toBeGreaterThan(310);
    expect(e.wpm).toBeLessThanOrEqual(320);
  });
  it("weights recent sessions more", () => {
    const older = Array.from({ length: 5 }, (_, i) => s(20, 20 * 200, `2026-10-0${i + 1}T10:00:00Z`));
    const recent = [s(20, 20 * 400, "2026-10-20T10:00:00Z")];
    const recentFirst = estimateWpm([...older, ...recent]).wpm;
    const recentOld = estimateWpm([...older, s(20, 20 * 400, "2026-09-01T10:00:00Z")]).wpm;
    expect(recentFirst).toBeGreaterThan(recentOld);
  });
  it("uses only the last 12 valid sessions", () => {
    const ancient = Array.from({ length: 10 }, (_, i) => s(60, 60 * 1000, `2025-01-${10 + i}T10:00:00Z`));
    const recent = Array.from({ length: 12 }, (_, i) => s(30, 30 * 250, `2026-10-${10 + i}T10:00:00Z`));
    expect(estimateWpm([...ancient, ...recent]).wpm).toBeLessThanOrEqual(250);
  });
  it("drops too-short and implausible sessions", () => {
    expect(isValidSession(s(0.5, 200, "x"))).toBe(false);
    expect(isValidSession(s(5, 100, "x"))).toBe(false); // 20 wpm
    expect(isValidSession(s(5, 10000, "x"))).toBe(false); // 2000 wpm — skimming
    expect(isValidSession(s(5, 1200, "x"))).toBe(true);
    expect(estimateWpm([s(5, 10000, "2026-01-01T00:00:00Z")]).basis).toBe("default");
  });
});

describe("ActivityTimer", () => {
  it("counts gaps up to 2 minutes and ignores idle gaps over 2 minutes", () => {
    const t = new ActivityTimer();
    t.signal(0);
    t.signal(60_000); // +60s
    t.signal(180_000); // +120s exactly → counts
    t.signal(180_000 + 121_000); // idle, ignored
    t.signal(180_000 + 121_000 + 30_000); // +30s
    expect(t.activeSeconds()).toBe(210);
  });
  it("pause banks the last gap and stops the clock", () => {
    const t = new ActivityTimer();
    t.signal(0);
    t.pause(50_000);
    expect(t.running).toBe(false);
    t.signal(10_000_000); // resume — no time added for the pause
    t.signal(10_010_000);
    expect(t.activeSeconds()).toBe(60);
    expect(t.drain()).toBe(60);
    expect(t.activeSeconds()).toBe(0);
  });
});

describe("positions & remaining words", () => {
  it("maps positions to absolute words and back", () => {
    expect(absoluteWord(chapters, { chapterIndex: 1, wordOffset: 500 })).toBe(1500);
    expect(positionFromAbsolute(chapters, 1500)).toEqual({ chapterIndex: 1, wordOffset: 500 });
    expect(positionFromAbsolute(chapters, 99999)).toEqual({ chapterIndex: 2, wordOffset: 3000 });
  });
  it("computes remaining words exactly from a bookmark", () => {
    expect(remainingWords(chapters)).toBe(6000);
    expect(remainingWords(chapters, { chapterIndex: 1, wordOffset: 500 })).toBe(4500);
    expect(chapterRemainingWords(chapters, { chapterIndex: 1, wordOffset: 500 })).toBe(1500);
    expect(percentRead(chapters, { chapterIndex: 2, wordOffset: 0 })).toBe(50);
  });
});

describe("estimates", () => {
  it("time to finish", () => {
    expect(minutesFor(4600, 230)).toBe(20);
    expect(formatMinutes(20)).toBe("20 min");
    expect(formatMinutes(200)).toBe("3 h 20 min");
    expect(formatMinutes(0.2)).toBe("under a minute");
  });
  it("reading days include today and the deadline day", () => {
    const now = new Date(2026, 10, 5, 9); // Thu 5 Nov
    expect(readingDaysUntil(now, new Date(2026, 10, 6))).toBe(2);
    expect(readingDaysUntil(now, new Date(2026, 10, 5, 23))).toBe(1);
    expect(readingDaysUntil(now, new Date(2026, 10, 4))).toBe(0);
    expect(readingDaysUntil(new Date(2026, 11, 31, 22), new Date(2027, 0, 2))).toBe(3);
  });
  it("can I finish by a date", () => {
    const now = new Date(2026, 10, 5, 9);
    const a = canFinishBy({ words: 230 * 120, wpm: 230, now, deadline: new Date(2026, 10, 8), typicalMinutesPerDay: 30 });
    expect(a).toMatchObject({ possible: true, daysAvailable: 4, requiredMinutesPerDay: 30, comfortable: true });
    const b = canFinishBy({ words: 230 * 600, wpm: 230, now, deadline: new Date(2026, 10, 6), typicalMinutesPerDay: 30 });
    expect(b.possible).toBe(true);
    expect(b.comfortable).toBe(false);
    const late = canFinishBy({ words: 230 * 60, wpm: 230, now: new Date(2026, 10, 5, 23, 30), deadline: new Date(2026, 10, 5), typicalMinutesPerDay: 30 });
    expect(late.possible).toBe(false);
    const past = canFinishBy({ words: 100, wpm: 230, now, deadline: new Date(2026, 10, 1), typicalMinutesPerDay: 30 });
    expect(past).toMatchObject({ possible: false, daysAvailable: 0 });
  });
  it("minutes per day for N days and finish date at a daily pace", () => {
    expect(minutesPerDayFor(230 * 100, 230, 5)).toBe(20);
    const d = finishDateAt(230 * 100, 230, 20, new Date(2026, 10, 5, 9));
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 10, 9]);
  });
  it("typical daily minutes from recent sessions", () => {
    const now = new Date(2026, 10, 5, 21);
    expect(typicalDailyMinutes([], now)).toBe(30);
    const sessions = [s(40, 9000, new Date(2026, 10, 4, 20).toISOString()), s(20, 4000, new Date(2026, 10, 5, 20).toISOString())];
    expect(typicalDailyMinutes(sessions, now)).toBe(30);
  });
});
