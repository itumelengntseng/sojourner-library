// L27: find words in a work, with the rules Chainline's "Find in this book" uses (CL62):
// capitals, accents, apostrophe styles and hyphens don't matter; the words stand together, in order,
// inside one paragraph; the last word may be the start of a longer one (3 letters or more).
// Chainline's twin words don't apply here: the Library's copies aren't marked.
import { splitParagraphs } from "../reader";

export const FIND_MAX_CHARS = 60;
export const FIND_SHOWN = 50;

/** The words of a text for finding: small letters, accents and apostrophe styles evened out, hyphens and dashes as spaces. */
export function findTokens(text: string): string[] {
  const t = text.replace(/\u00a0/g, " ").replace(/[\u2018\u2019]/g, "'").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  return t.match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];
}

/** The query as it will be looked for, or null when it isn't 2 to 60 characters of words. */
export function findQuery(raw: unknown): string[] | null {
  if (typeof raw !== "string") return null;
  const text = raw.split(/\s+/).filter(Boolean).join(" ");
  const want = findTokens(text);
  if (text.length > FIND_MAX_CHARS || want.join("").length < 2) return null;
  return want;
}

/** How many times these words stand together, in order, in one paragraph's words. */
export function countIn(words: string[], want: string[]): number {
  if (!want.length) return 0;
  const k = want.length, tail = want[k - 1];
  const ends = (w: string) => w === tail || (tail.length >= 3 && w.startsWith(tail));
  let n = 0;
  for (let i = 0; i + k <= words.length; i++) {
    if (!ends(words[i + k - 1])) continue;
    let ok = true;
    for (let j = 0; j < k - 1 && ok; j++) ok = words[i + j] === want[j];
    if (ok) n++;
  }
  return n;
}

export interface FindHit { position: number; chapter: string; paragraph: number; count: number }
export interface FindResult {
  hits: FindHit[]; found: number; times: number;
  /** L40: paragraphs found in each chapter with any, in reading order, from every paragraph found (not only those listed) */ byChapter: { position: number; chapter: string; paragraphs: number }[];
  /** L39: the one chapter looked in, by title (none: the whole work) */ chapter?: string;
}

/** Every paragraph of the work holding the words: chapter, paragraph index (as the reading room splits it) and times. */
export function findInChapters(chapters: { position: number; title: string; body: string }[], want: string[], shown = FIND_SHOWN): FindResult {
  const all: FindHit[] = [];
  let times = 0;
  for (const c of [...chapters].sort((a, b) => a.position - b.position)) {
    for (const p of splitParagraphs(c.body)) {
      const count = countIn(findTokens(p.text), want);
      if (count) { all.push({ position: c.position, chapter: c.title, paragraph: p.index, count }); times += count; }
    }
  }
  const byChapter: FindResult["byChapter"] = [];
  for (const h of all) {
    const last = byChapter[byChapter.length - 1];
    if (last && last.position === h.position) last.paragraphs++;
    else byChapter.push({ position: h.position, chapter: h.chapter, paragraphs: 1 });
  }
  return { hits: all.slice(0, shown), found: all.length, times, byChapter };
}

export interface FindGroup { position: number; chapter: string; paragraphs: number; hits: { hit: FindHit; index: number }[] }

/** L40: the listed hits under their chapters, each with its count from every paragraph found; `index` is the hit's place in the list. */
export function groupFindHits(r: Pick<FindResult, "hits"> & { byChapter?: FindResult["byChapter"] }): FindGroup[] {
  const total = new Map((r.byChapter ?? []).map((c) => [c.position, c.paragraphs]));
  const out: FindGroup[] = [];
  r.hits.forEach((hit, index) => {
    const last = out[out.length - 1];
    if (last && last.position === hit.position) last.hits.push({ hit, index });
    else out.push({ position: hit.position, chapter: hit.chapter, paragraphs: 0, hits: [{ hit, index }] });
  });
  for (const g of out) g.paragraphs = total.get(g.position) ?? g.hits.length;
  return out;
}

/** L39: only the chapter at this position (for "This chapter only"), or null when the work has no such chapter. */
export function oneChapter<C extends { position: number; title: string }>(chapters: C[], position: unknown): C[] | null {
  if (typeof position !== "number" || !Number.isInteger(position)) return null;
  const c = chapters.find((x) => x.position === position);
  return c ? [c] : null;
}

/** L39: find in one chapter of the work; the result names the chapter. */
export function findInOneChapter(chapters: { position: number; title: string; body: string }[], position: unknown, want: string[], shown = FIND_SHOWN): FindResult | null {
  const only = oneChapter(chapters, position);
  return only ? { ...findInChapters(only, want, shown), chapter: only[0].title } : null;
}

/** What the reading room says above the results. */
export function findSummary(query: string, r: FindResult): string {
  const q = `“${query.split(/\s+/).filter(Boolean).join(" ")}”`;
  if (r.chapter !== undefined) {
    if (!r.found) return `${q} isn't in ${r.chapter}.`;
    const more = r.found > r.hits.length ? `; the first ${r.hits.length} are below` : "";
    return `${q} is in ${r.found} paragraph${r.found === 1 ? "" : "s"} of ${r.chapter}${more}.`;
  }
  if (!r.found) return `${q} isn't in this work.`;
  const chapters = new Set(r.hits.map((h) => h.position)).size;
  const more = r.found > r.hits.length ? `; the first ${r.hits.length} are below` : "";
  return `${q} is in ${r.found} paragraph${r.found === 1 ? "" : "s"}${r.found > r.hits.length ? "" : ` across ${chapters} chapter${chapters === 1 ? "" : "s"}`}${more}.`;
}

// ── L28: the Writer's Room finds words across every work, with the sentence around each place ─────────────

export const ROOM_FIND_SHOWN = 200;
export const SENTENCE_MOST = 280;

/** A paragraph's words as findTokens gives them, each with where it stands in the paragraph. */
export function findSpans(text: string): { word: string; start: number; end: number }[] {
  let norm = "";
  const idx: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const n = text[i].replace("\u00a0", " ").replace(/[\u2018\u2019]/, "'").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
    for (const c of n) { norm += c; for (let k = 0; k < c.length; k++) idx.push(i); }
  }
  const out: { word: string; start: number; end: number }[] = [];
  for (const m of norm.matchAll(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu)) {
    const a = m.index ?? 0, z = a + m[0].length;
    out.push({ word: m[0], start: idx[a], end: idx[z - 1] + 1 });
  }
  return out;
}

const SENTENCE_END = /[.!?\u2026]+["'\u201d\u2019)\]]*(?=\s|$)/g;

/** The sentence of a paragraph holding text[a, z), cut to about `most` characters around it, with where the words stand in it. */
export function sentenceAround(text: string, a: number, z: number, most = SENTENCE_MOST): { sentence: string; at: [number, number] } {
  let start = 0, end = text.length;
  for (const m of text.matchAll(SENTENCE_END)) {
    const e = (m.index ?? 0) + m[0].length;
    if (e <= a) start = e;
    else if ((m.index ?? 0) >= z) { end = e; break; }
  }
  while (start < a && /\s/.test(text[start])) start++;
  while (end > z && /\s/.test(text[end - 1])) end--;
  let lead = "", tail = "";
  if (end - start > most) {
    const room = Math.floor(Math.max(0, most - (z - a)) / 2);
    if (a - start > room) { const cut = text.lastIndexOf(" ", a - room); start = cut > start ? cut + 1 : a - room; lead = "…"; }
    if (end - z > room) { const cut = text.indexOf(" ", z + room); if (cut !== -1 && cut < end) { end = cut; tail = "…"; } }
  }
  return { sentence: lead + text.slice(start, end) + tail, at: [lead.length + a - start, lead.length + z - start] };
}

export interface RoomFindLine { slug: string; title: string; position: number; chapter: string; paragraph: number; sentence: string; at: [number, number] }
export interface RoomFindResult {
  lines: RoomFindLine[]; found: number; works: number;
  /** L31: the one work looked in, by title (none: every work) */ work?: string;
  /** L36: the one chapter of that work looked in, by title (none: every chapter) */ chapter?: string;
  /** L46: only works shared with readers were looked in */ shared?: boolean;
  /** L34: how many times in each work with a hit, from the full count, in the order searched */ perWork?: { slug: string; title: string; found: number }[];
  /** L43: how many times in each chapter with a hit, from the full count, in shelf then reading order */ perChapter?: { slug: string; position: number; chapter: string; found: number }[];
}

/** Every place the words stand in these works, in shelf order then reading order, one line per sentence. */
export function findSentences(works: { slug: string; title: string; chapters: { position: number; title: string; body: string }[] }[], want: string[], shown = ROOM_FIND_SHOWN): RoomFindResult {
  const lines: RoomFindLine[] = [];
  const perWork: { slug: string; title: string; found: number }[] = [];
  const perChapter: { slug: string; position: number; chapter: string; found: number }[] = [];
  let found = 0;
  const k = want.length;
  for (const w of works) {
    const before = found;
    for (const c of [...w.chapters].sort((x, y) => x.position - y.position)) {
      const inChapter = found;
      for (const p of splitParagraphs(c.body)) {
        const spans = findSpans(p.text), words = spans.map((s) => s.word), seen = new Set<string>();
        for (let i = 0; i + k <= words.length; i++) {
          if (!countIn(words.slice(i, i + k), want)) continue;
          found++;
          const s = sentenceAround(p.text, spans[i].start, spans[i + k - 1].end);
          if (seen.has(s.sentence) || lines.length >= shown) continue;
          seen.add(s.sentence);
          lines.push({ slug: w.slug, title: w.title, position: c.position, chapter: c.title, paragraph: p.index, ...s });
        }
      }
      if (found > inChapter) perChapter.push({ slug: w.slug, position: c.position, chapter: c.title, found: found - inChapter });
    }
    if (found > before) perWork.push({ slug: w.slug, title: w.title, found: found - before });
  }
  return { lines, found, works: perWork.length, perWork, perChapter };
}

/** L43: each work with a hit and how many times the words stand in each of its chapters, from the full count
 * (shelf then reading order); none when one chapter was looked in. Chapter titles and numbers only, never text. */
export function roomFindChapters(r: RoomFindResult): { slug: string; title: string; chapters: { position: number; chapter: string; found: number }[] }[] {
  if (r.chapter || !r.perChapter?.length) return [];
  const out: { slug: string; title: string; chapters: { position: number; chapter: string; found: number }[] }[] = [];
  for (const c of r.perChapter) {
    let w = out.find((x) => x.slug === c.slug);
    if (!w) { w = { slug: c.slug, title: r.perWork?.find((x) => x.slug === c.slug)?.title ?? r.work ?? c.slug, chapters: [] }; out.push(w); }
    w.chapters.push({ position: c.position, chapter: c.chapter, found: c.found });
  }
  return out;
}

/** L43: "Chapter 2 · 6, Chapter 3 · 2" for one work's chapters. */
export function roomFindChapterLine(chapters: { chapter: string; found: number }[]): string {
  return chapters.map((c) => `${c.chapter} · ${c.found}`).join(", ");
}

/** L34: "Work One 40 · Work Three 12": the times the words stand in each work with a hit (empty for one work, or none). */
export function roomFindPerWork(r: RoomFindResult): string {
  if (r.work || !r.perWork?.length) return "";
  return r.perWork.map((w) => `${w.title} ${w.found}`).join(" · ");
}

/** L31/L36: the one work looked in, and its one chapter if narrowed ("Work One, Chapter 3"); none for every work. */
export function roomFindWhere(r: RoomFindResult): string | undefined {
  if (!r.work) return undefined;
  return r.chapter ? `${r.work}, ${r.chapter}` : r.work;
}

/** "2 works", or "2 shared works" when only those were looked in (L46). */
export function roomFindWorks(r: RoomFindResult): string {
  return `${r.works} ${r.shared ? "shared " : ""}work${r.works === 1 ? "" : "s"}`;
}

/** What the Writer's Room says above the lines. */
export function roomFindSummary(query: string, r: RoomFindResult): string {
  const q = `“${query.split(/\s+/).filter(Boolean).join(" ")}”`;
  const one = roomFindWhere(r);
  if (!r.found) return one ? `${q} isn't in ${one}.` : r.shared ? `${q} isn't in any work shared with readers.` : `${q} isn't in any work on the shelves.`;
  const n = r.lines.length, where = one ?? roomFindWorks(r);
  return `${q} is found ${r.found} time${r.found === 1 ? "" : "s"} in ${where}${n < r.found ? `; ${n} sentence${n === 1 ? "" : "s"} below` : ""}.`;
}

// ── L29: the Writer's Room's find lines as a spreadsheet file ─────────────────────────────────────────────

/** A spreadsheet would run a cell that starts like a formula: keep it as text. Quotes, commas and line breaks are quoted. */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Work, chapter, paragraph and sentence for the lines on screen, then the full count (with a BOM, so spreadsheets read UTF-8). */
export function roomFindCsv(query: string, r: RoomFindResult): string {
  const rows = [["work", "chapter", "paragraph", "sentence"], ...r.lines.map((l) => [l.title, l.chapter, l.paragraph + 1, l.sentence])];
  const q = query.split(/\s+/).filter(Boolean).join(" "), n = r.lines.length;
  const count = `“${q}” found ${r.found} time${r.found === 1 ? "" : "s"} in ${roomFindWhere(r) ?? roomFindWorks(r)}; ${n} sentence${n === 1 ? "" : "s"} listed`;
  const per = roomFindPerWork(r);  // L34: and how many times in each work
  return "\ufeff" + [...rows.map((row) => row.map(csvCell).join(",")), "", csvCell(count), ...(per ? [csvCell(per)] : [])].join("\r\n") + "\r\n";
}

/** writers-room-find-<words>-<day>.csv */
export function roomFindFilename(query: string, at: Date): string {
  const stem = findTokens(query).join("-").replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "") || "words";
  return `writers-room-find-${stem}-${at.toISOString().slice(0, 10)}.csv`;
}

// ── L30: the found words in the paragraph "Find in this work" opens, marked for a moment ───────────────────

/** Where these words stand in a paragraph's text: [start, end) character ranges, in order. */
export function findRanges(text: string, want: string[]): [number, number][] {
  const spans = findSpans(text), words = spans.map((s) => s.word), k = want.length, out: [number, number][] = [];
  if (!k) return out;
  for (let i = 0; i + k <= words.length; i++) if (countIn(words.slice(i, i + k), want)) out.push([spans[i].start, spans[i + k - 1].end]);
  return out;
}

/** One stretch of a paragraph split at the found ranges (absolute offsets, as the reading room's `data-start`). */
export function splitAtRanges(text: string, start: number, ranges: [number, number][]): { text: string; start: number; found: boolean }[] {
  const out: { text: string; start: number; found: boolean }[] = [];
  let i = 0;
  for (const [a0, z0] of ranges) {
    const a = Math.max(a0 - start, i), z = Math.min(z0 - start, text.length);
    if (z <= a) continue;
    if (a > i) out.push({ text: text.slice(i, a), start: start + i, found: false });
    out.push({ text: text.slice(a, z), start: start + a, found: true });
    i = z;
  }
  if (i < text.length || !out.length) out.push({ text: text.slice(i), start: start + i, found: false });
  return out;
}

/** The hand-over between "Find in this work" and the chapter it opens (kept for this tab only, never in the address). */
export const FIND_MARK_KEY = "soj:find-mark";
export const FIND_MARK_MS = 6000;

// ── L32: the reader's last five searches in "Find in this work", kept only in this browser ────────────────

export const RECENT_FINDS_KEY = "soj:recent-finds";
export const RECENT_FINDS_MAX = 5;
/** L45: the Writer's Room's "Find across your works" keeps its own last five, apart from a reader's. */
export const ROOM_RECENT_FINDS_KEY = "soj:room-recent-finds";

/** The kept list, read safely from whatever the browser holds. */
export function parseRecentFinds(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, RECENT_FINDS_MAX) : [];
  } catch { return []; }
}

/** A new search goes first; the same words (any capitals) move up rather than repeat; five at most. */
export function keepRecentFind(list: string[], query: string): string[] {
  const q = query.split(/\s+/).filter(Boolean).join(" ");
  if (!q) return list.slice(0, RECENT_FINDS_MAX);
  return [q, ...list.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, RECENT_FINDS_MAX);
}

// ── L35: step through the places a "Find in this work" search found, across chapters ───────────────────────

/** The run of found places, kept for this tab only (never in the address): the words, every hit listed, and where we are. */
export const FIND_RUN_KEY = "soj:find-run";
export interface FindRun { slug: string; query: string; hits: [number, number][]; i: number }

/** A run made from a search's hits, standing at hit i. */
export function makeFindRun(slug: string, query: string, hits: { position: number; paragraph: number }[], i: number): FindRun | null {
  if (!hits.length || i < 0 || i >= hits.length || !findQuery(query)) return null;
  return { slug, query, hits: hits.map((h) => [h.position, h.paragraph]), i };
}

/** The kept run, read safely, for this work only. */
export function parseFindRun(raw: string | null, slug: string): FindRun | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<FindRun> | null;
    if (!v || v.slug !== slug || typeof v.query !== "string" || !findQuery(v.query) || !Array.isArray(v.hits) || !v.hits.length) return null;
    const hits = v.hits.filter((h): h is [number, number] => Array.isArray(h) && h.length === 2 && h.every((x) => Number.isInteger(x) && x >= 0));
    if (hits.length !== v.hits.length || !Number.isInteger(v.i) || v.i! < 0 || v.i! >= hits.length) return null;
    return { slug, query: v.query, hits, i: v.i! };
  } catch { return null; }
}

/** One step back (-1) or on (+1); null past either end. */
export function stepFindRun(run: FindRun, d: -1 | 1): FindRun | null {
  const i = run.i + d;
  return i < 0 || i >= run.hits.length ? null : { ...run, i };
}

/** "“words”: found place 2 of 40", and L41: "· Chapter 2", the chapter of the place it stands on, when its title is given */
export function findRunLabel(run: FindRun, chapter?: string): string {
  const ch = chapter?.trim();
  return `“${run.query.split(/\s+/).filter(Boolean).join(" ")}”: found place ${run.i + 1} of ${run.hits.length}${ch ? ` · ${ch}` : ""}`;
}

/** L41: the title of the chapter the run stands in, from the work's chapters. */
export function findRunChapter(run: FindRun, chapters: { position: number; title: string }[]): string | undefined {
  const at = run.hits[run.i]?.[0];
  return chapters.find((c) => c.position === at)?.title;
}

// ── L38: a line opened from the Writer's Room's "Find across your works" starts the run over that work's places ─

/** The run over one work's places from the Writer's Room's lines (one per paragraph, in reading order), standing at
 *  the line opened; null if that line isn't there. */
export function roomFindRun(query: string, lines: RoomFindLine[], at: number): FindRun | null {
  const opened = lines[at];
  if (!opened) return null;
  const hits: { position: number; paragraph: number }[] = [];
  const seen = new Set<string>();
  for (const l of lines) {
    if (l.slug !== opened.slug) continue;
    const k = `${l.position}:${l.paragraph}`;
    if (seen.has(k)) continue;
    seen.add(k); hits.push({ position: l.position, paragraph: l.paragraph });
  }
  const i = hits.findIndex((h) => h.position === opened.position && h.paragraph === opened.paragraph);
  return makeFindRun(opened.slug, query, hits, i);
}
