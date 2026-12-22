import {
  canFinishBy, chapterRemainingWords, finishDateAt, formatMinutes, minutesFor, minutesPerDayFor,
  remainingWords, startOfDay, type ChapterStat, type Position,
} from "./engine";

export type Intent =
  | { kind: "finish" }
  | { kind: "chapterLeft" }
  | { kind: "byDate"; date: Date; label: string }
  | { kind: "perDay"; days: number }
  | { kind: "atPace"; minutesPerDay: number }
  | { kind: "unknown" };

const DAY = 86_400_000;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, sixty: 60, ninety: 90,
};
const NUM = `(\\d+(?:\\.\\d+)?|${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join("|")})`;

function num(s: string): number {
  return NUMBER_WORDS[s] ?? Number(s);
}

function addDays(d: Date, n: number): Date {
  const x = startOfDay(d);
  return startOfDay(new Date(x.getTime() + n * DAY + DAY / 2));
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

/** Parse a deadline expression. Returns null if none found. */
export function parseDate(text: string, now: Date): { date: Date; label: string } | null {
  const t = text.toLowerCase();
  if (/\b(today|tonight|this evening)\b/.test(t)) return { date: startOfDay(now), label: "tonight" };
  if (/\btomorrow\b/.test(t)) return { date: addDays(now, 1), label: "tomorrow" };
  if (/\b(end of (the |this )?week|the weekend|this weekend)\b/.test(t)) {
    const d = addDays(now, (7 - now.getDay()) % 7);
    return { date: d, label: fmtDate(d) };
  }
  if (/\bend of (the |this )?month\b/.test(t)) {
    const d = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { date: d, label: fmtDate(d) };
  }
  if (/\bend of (the |this )?year\b/.test(t)) {
    const d = new Date(now.getFullYear(), 11, 31);
    return { date: d, label: fmtDate(d) };
  }
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return { date: d, label: fmtDate(d) };
  }
  const mon = MONTHS.map((m) => m.slice(0, 3)).join("|");
  const md = new RegExp(`\\b(${mon})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(t) ??
    null;
  const dm = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${mon})[a-z]*\\b`).exec(t);
  if (md || dm) {
    const month = MONTHS.findIndex((m) => m.startsWith((md ? md[1] : dm![2]).slice(0, 3)));
    const day = Number(md ? md[2] : dm![1]);
    let d = new Date(now.getFullYear(), month, day);
    if (d.getTime() < startOfDay(now).getTime()) d = new Date(now.getFullYear() + 1, month, day);
    return { date: d, label: fmtDate(d) };
  }
  const wd = new RegExp(`\\b(next |this |on |by )?(${WEEKDAYS.join("|")}|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\\b`).exec(t);
  if (wd) {
    const target = WEEKDAYS.findIndex((w) => w.startsWith(wd[2].slice(0, 3)));
    let delta = (target - now.getDay() + 7) % 7;
    if (wd[1]?.trim() === "next" && delta === 0) delta = 7;
    const d = addDays(now, delta);
    return { date: d, label: fmtDate(d) };
  }
  return null;
}

export function parseQuery(input: string, now: Date): Intent {
  const t = input.toLowerCase().replace(/[?!,]|\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return { kind: "unknown" };

  // "20 minutes a day", "half an hour a day", "an hour each day"
  const pace = new RegExp(`\\b(half an hour|${NUM}\\s*(min|mins|minutes|minute|hours|hour|hrs|hr|h))\\s*(a|per|each|every)\\s*(day|night|evening)\\b`).exec(t);
  if (pace) {
    const minutes = pace[1] === "half an hour" ? 30 : num(pace[2]) * (/^h/.test(pace[3]) ? 60 : 1);
    if (minutes > 0) return { kind: "atPace", minutesPerDay: minutes };
  }

  // "in 5 days", "within two weeks", "over a week"
  const span = new RegExp(`\\b(in|within|over|across|inside)\\s+(?:the next\\s+)?${NUM}\\s*(days?|weeks?|nights?)\\b`).exec(t);
  if (span) {
    const n = num(span[2]) * (/^week/.test(span[3]) ? 7 : 1);
    if (n > 0) return { kind: "perDay", days: Math.round(n) };
  }
  if (/\b(in|within) a week\b/.test(t)) return { kind: "perDay", days: 7 };

  if (/\bchapter\b/.test(t) && /\b(left|remain|remaining|rest|finish|end|through)\b/.test(t)) return { kind: "chapterLeft" };

  if (/\b(by|before|until|till|for)\b/.test(t) || /\b(finish|done|through)\b/.test(t)) {
    const d = parseDate(t, now);
    if (d) return { kind: "byDate", ...d };
  }

  if (/\b(how long|how much time|time left|remaining|left|finish|minutes|hours)\b/.test(t)) return { kind: "finish" };
  return { kind: "unknown" };
}

export interface QueryContext {
  chapters: ChapterStat[];
  position: Position | null;
  wpm: number;
  typicalMinutesPerDay: number;
  now: Date;
  title: string;
}

export function answerIntent(intent: Intent, c: QueryContext): string {
  const words = remainingWords(c.chapters, c.position);
  const total = minutesFor(words, c.wpm);
  const pace = `at your ${c.wpm} wpm`;
  if (words === 0 && intent.kind !== "chapterLeft" && intent.kind !== "unknown")
    return `You have reached the last page of ${c.title}.`;
  switch (intent.kind) {
    case "finish":
      return `About ${formatMinutes(total)} to finish ${c.title} — ${words.toLocaleString("en")} words left ${pace}.`;
    case "chapterLeft": {
      const pos = c.position ?? { chapterIndex: c.chapters[0]?.index ?? 0, wordOffset: 0 };
      const cw = chapterRemainingWords(c.chapters, pos);
      const ch = c.chapters.find((x) => x.index === pos.chapterIndex);
      return cw === 0
        ? `You're at the end of ${ch?.title ?? "this chapter"}.`
        : `About ${formatMinutes(minutesFor(cw, c.wpm))} left in ${ch?.title ?? "this chapter"} (${cw.toLocaleString("en")} words).`;
    }
    case "byDate": {
      const a = canFinishBy({ words, wpm: c.wpm, now: c.now, deadline: intent.date, typicalMinutesPerDay: c.typicalMinutesPerDay });
      if (a.daysAvailable === 0) return `${intent.label[0].toUpperCase()}${intent.label.slice(1)} has already passed.`;
      if (!a.possible) return `Not by ${intent.label} — it needs about ${formatMinutes(a.totalMinutes)} of reading, more than the time left.`;
      const per = formatMinutes(a.requiredMinutesPerDay);
      const span = a.daysAvailable === 1 ? "today" : `each of the next ${a.daysAvailable} days`;
      return a.comfortable
        ? `Yes — about ${per} ${span} gets you there by ${intent.label}, within your usual ${a.typicalMinutesPerDay} min a day.`
        : `Possible, but it means about ${per} ${span} — more than your usual ${a.typicalMinutesPerDay} min a day.`;
    }
    case "perDay": {
      const per = minutesPerDayFor(words, c.wpm, intent.days);
      const note = per <= c.typicalMinutesPerDay ? `within your usual ${c.typicalMinutesPerDay} min` : `above your usual ${c.typicalMinutesPerDay} min`;
      return `To finish in ${intent.days} day${intent.days === 1 ? "" : "s"}, read about ${formatMinutes(per)} a day (${note}).`;
    }
    case "atPace": {
      const d = finishDateAt(words, c.wpm, intent.minutesPerDay, c.now);
      const days = Math.max(1, Math.ceil(total / intent.minutesPerDay));
      return `At ${formatMinutes(intent.minutesPerDay)} a day you'd finish in ${days} day${days === 1 ? "" : "s"} — around ${fmtDate(d)}.`;
    }
    default:
      return `Try: "how long to finish?", "can I finish by Friday?", "minutes a day to finish in 5 days", or "time left in this chapter".`;
  }
}

export function ask(input: string, ctx: QueryContext): { intent: Intent; answer: string } {
  const intent = parseQuery(input, ctx.now);
  return { intent, answer: answerIntent(intent, ctx) };
}
