// The reading room: pure helpers for paragraphs, bookmarks, highlights and settings.
// Offsets: highlights and notes use character offsets into the chapter's text;
// bookmarks use word offsets into the whole work (as the checkout engine does).
import { countWords } from "./engine/readingTime";

export interface Paragraph {
  index: number;
  start: number; // char offset of the first character in the chapter text
  end: number; // exclusive
  text: string;
  wordsBefore: number; // words in the chapter before this paragraph
}

/** Splits chapter text on blank lines, keeping exact character offsets. */
export function splitParagraphs(body: string): Paragraph[] {
  const out: Paragraph[] = [];
  const re = /[^\n]+(?:\n(?!\s*\n)[^\n]*)*/g;
  let words = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (!text) continue;
    const start = m.index + lead;
    out.push({ index: out.length, start, end: start + text.length, text, wordsBefore: words });
    words += countWords(text);
  }
  return out;
}

// ── Bookmarks ────────────────────────────────────────────────────────────────

export interface ChapterLengths {
  position: number;
  words: number;
}

/** Words in the work before the start of chapter `position` (1-based). */
export function wordsBeforeChapter(chapters: ChapterLengths[], position: number): number {
  return chapters.filter((c) => c.position < position).reduce((s, c) => s + c.words, 0);
}

/** Work-level word offset for the start of a paragraph. */
export function bookmarkOffset(chapters: ChapterLengths[], position: number, para: Paragraph): number {
  return wordsBeforeChapter(chapters, position) + para.wordsBefore;
}

/** Where a work-level word offset lands: chapter position and paragraph index. */
export function locateBookmark(
  chapters: ChapterLengths[],
  wordOffset: number,
): { position: number; wordsIntoChapter: number } {
  const sorted = [...chapters].sort((a, b) => a.position - b.position);
  let before = 0;
  for (const c of sorted) {
    if (wordOffset < before + c.words) return { position: c.position, wordsIntoChapter: wordOffset - before };
    before += c.words;
  }
  const last = sorted[sorted.length - 1];
  return last ? { position: last.position, wordsIntoChapter: last.words } : { position: 1, wordsIntoChapter: 0 };
}

export function paragraphAtWord(paras: Paragraph[], wordsIntoChapter: number): number {
  let idx = 0;
  for (const p of paras) if (p.wordsBefore <= wordsIntoChapter) idx = p.index;
  return idx;
}

// ── Highlights ───────────────────────────────────────────────────────────────

export type HighlightColour = "lamplight" | "ochre" | "sky";
export const HIGHLIGHT_COLOURS: HighlightColour[] = ["lamplight", "ochre", "sky"];

export interface Highlight {
  id: string;
  start: number;
  end: number;
  colour: HighlightColour;
}

export interface Segment {
  text: string;
  start: number;
  highlight: Highlight | null;
}

/** Cuts a paragraph into plain and highlighted runs. Later highlights win overlaps. */
export function segmentParagraph(para: Paragraph, highlights: Highlight[]): Segment[] {
  const len = para.end - para.start;
  const owner: (Highlight | null)[] = new Array(len).fill(null);
  for (const h of highlights) {
    const a = Math.max(h.start, para.start) - para.start;
    const b = Math.min(h.end, para.end) - para.start;
    for (let i = a; i < b; i++) owner[i] = h;
  }
  const out: Segment[] = [];
  let i = 0;
  while (i < len) {
    const h = owner[i];
    let j = i + 1;
    while (j < len && owner[j] === h) j++;
    out.push({ text: para.text.slice(i, j), start: para.start + i, highlight: h });
    i = j;
  }
  return out;
}

/** Validates a selection: inside the chapter, non-empty, trimmed of surrounding spaces. */
export function normaliseSelection(body: string, start: number, end: number): { start: number; end: number } | null {
  let a = Math.max(0, Math.min(start, end));
  let b = Math.min(body.length, Math.max(start, end));
  while (a < b && /\s/.test(body[a])) a++;
  while (b > a && /\s/.test(body[b - 1])) b--;
  return b > a ? { start: a, end: b } : null;
}

// ── Notes ────────────────────────────────────────────────────────────────────

export interface MarginNote {
  id: string;
  anchor: number; // char offset of the paragraph start the note sits beside
  body: string;
  createdAt: number;
}

export const NOTE_MAX = 10_000;

export function cleanNote(body: string): string | null {
  const t = body.replace(/\r\n/g, "\n").trim();
  return t.length === 0 || t.length > NOTE_MAX ? null : t;
}

export function notesByParagraph(paras: Paragraph[], notes: MarginNote[]): Map<number, MarginNote[]> {
  const map = new Map<number, MarginNote[]>();
  for (const n of notes) {
    const p = paras.find((x) => n.anchor >= x.start && n.anchor < x.end) ?? paras.find((x) => x.start >= n.anchor);
    if (!p) continue;
    map.set(p.index, [...(map.get(p.index) ?? []), n].sort((a, b) => a.createdAt - b.createdAt));
  }
  return map;
}

// ── Reading settings ────────────────────────────────────────────────────────

export type ReaderTheme = "dark" | "sepia" | "light";
export type ReaderLayout = "scroll" | "paged";

export interface ReaderSettings {
  theme: ReaderTheme;
  layout: ReaderLayout;
  fontSize: number; // px
  /** L59: hold the screen awake while a chapter is open (Screen Wake Lock). */
  keepScreenOn: boolean;
  /** L60: line spacing, kept with the other settings in this browser. */
  lineSpacing: LineSpacing;
  /** L62: the reading ruler behind the line tapped or clicked. */
  ruler: boolean;
  /** L65: how wide the text runs on a wide screen (the line length); a phone's text is the screen's width. */
  textWidth: TextWidth;
}

export type TextWidth = "narrow" | "standard" | "wide";
export const TEXT_WIDTHS: TextWidth[] = ["narrow", "standard", "wide"];
/** The reading column's widest, in rem (Standard is the room's long-standing max-w-3xl), and its name on the button. */
export const TEXT_WIDTH_REM: Record<TextWidth, number> = { narrow: 36, standard: 48, wide: 64 };
export const TEXT_WIDTH_NAME: Record<TextWidth, string> = { narrow: "Narrow", standard: "Standard", wide: "Wide" };
export function nextTextWidth(w: TextWidth): TextWidth {
  return TEXT_WIDTHS[(TEXT_WIDTHS.indexOf(w) + 1) % TEXT_WIDTHS.length];
}

export type LineSpacing = "close" | "standard" | "open";
export const LINE_SPACINGS: LineSpacing[] = ["close", "standard", "open"];
/** Line height for each step (Standard is the room's long-standing 1.625) and its name on the button. */
export const LINE_HEIGHT: Record<LineSpacing, number> = { close: 1.45, standard: 1.625, open: 1.95 };
export const LINE_SPACING_NAME: Record<LineSpacing, string> = { close: "Close", standard: "Standard", open: "Open" };
export function nextLineSpacing(s: LineSpacing): LineSpacing {
  return LINE_SPACINGS[(LINE_SPACINGS.indexOf(s) + 1) % LINE_SPACINGS.length];
}

export const DEFAULT_SETTINGS: ReaderSettings = { theme: "dark", layout: "scroll", fontSize: 19, keepScreenOn: false, lineSpacing: "standard", ruler: false, textWidth: "standard" };
export const FONT_MIN = 15;
export const FONT_MAX = 28;

export function parseSettings(raw: string | null | undefined): ReaderSettings {
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<ReaderSettings>;
    return {
      theme: v.theme === "sepia" || v.theme === "light" ? v.theme : "dark",
      layout: v.layout === "paged" ? "paged" : "scroll",
      fontSize: typeof v.fontSize === "number" && Number.isFinite(v.fontSize)
        ? Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(v.fontSize)))
        : DEFAULT_SETTINGS.fontSize,
      keepScreenOn: v.keepScreenOn === true,
      lineSpacing: v.lineSpacing === "close" || v.lineSpacing === "open" ? v.lineSpacing : "standard",
      ruler: v.ruler === true,
      textWidth: v.textWidth === "narrow" || v.textWidth === "wide" ? v.textWidth : "standard",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

// L64: "Reset reading settings" puts every setting back to DEFAULT_SETTINGS in one tap, with an Undo for a few seconds.
export const RESET_UNDO_MS = 8000;
const SETTING_KEYS: (keyof ReaderSettings)[] = ["theme", "layout", "fontSize", "keepScreenOn", "lineSpacing", "ruler", "textWidth"];
/** True when two settings agree on every field. */
export function sameSettings(a: ReaderSettings, b: ReaderSettings): boolean {
  return SETTING_KEYS.every((k) => a[k] === b[k]);
}
/** What a reset would do from `s`: the settings to keep for Undo (null when already at the defaults) and the line to say. */
export function resetPlan(s: ReaderSettings): { undo: ReaderSettings | null; message: string } {
  if (sameSettings(parseSettings(JSON.stringify(s)), DEFAULT_SETTINGS)) return { undo: null, message: "These are already the reading room's defaults." };
  return { undo: { ...s }, message: `Reading settings back to the defaults. Undo within ${RESET_UNDO_MS / 1000} seconds.` };
}

/** L66: where the reading room starts. With settings kept for a signed-in card holder (library mode) those win and
 *  this browser takes them; with none kept yet, this browser's settings are used, and handed to the library only if
 *  they differ from the defaults (so a first device at the defaults doesn't write a row). Preview: the browser's. */
export function startingSettings(local: ReaderSettings, server: { kept: ReaderSettings | null } | null | undefined): { settings: ReaderSettings; keepLocal: boolean } {
  if (server?.kept) return { settings: parseSettings(JSON.stringify(server.kept)), keepLocal: false };
  return { settings: local, keepLocal: !!server && !sameSettings(local, DEFAULT_SETTINGS) };
}

/** Lamplit stone, an old paperback, or a bright reading table. */
/** Page background per theme (kept in step with THEME_CLASSES) and a focus ring that stands out on it (≥ 3:1). */
export const THEME_BACKGROUND: Record<ReaderTheme, string> = { dark: "#1d1a17", sepia: "#efe0c2", light: "#fbf8f2" };
export const FOCUS_RING: Record<ReaderTheme, string> = { dark: "#f2c57c", sepia: "#6b4428", light: "#6b4428" };

export const THEME_CLASSES: Record<ReaderTheme, string> = {
  dark: "bg-ink text-paper",
  sepia: "bg-[#efe0c2] text-[#3b2a1a]",
  light: "bg-[#fbf8f2] text-[#1d1a17]",
};

export const HIGHLIGHT_CLASSES: Record<HighlightColour, string> = {
  lamplight: "bg-[#f2c57c]/45",
  ochre: "bg-[#d9822b]/40",
  sky: "bg-[#7fb2d9]/40",
};
