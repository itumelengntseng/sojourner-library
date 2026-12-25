// L48: before "Send to Chainline", compare the work with the edition Itu sent last time, in the browser.
// The same reading as Chainline's `import_books.py edition --check` (CL85): chapters are matched by
// title, then by identical words, then by place when most words agree. Only titles and counts come
// out of it, never chapter text. Pure, so it is unit-tested and runs without the server.
import { parseManuscript } from "./manuscript";

export type EditionChange = "new" | "gone" | "renamed" | "reworded" | "moved" | "same";
export interface EditionRow {
  /** Number in the work as it stands now (for "gone": its number in the earlier edition). */
  position: number;
  title: string;
  kinds: EditionChange[];
  words: number;
  was?: { position: number; title: string; words: number };
  /** About how many words changed (reworded only). */
  changed?: number;
}
export interface EditionComparison {
  rows: EditionRow[];
  counts: Record<EditionChange, number>;
  before: { chapters: number; words: number };
  now: { chapters: number; words: number };
  /** Chapters among the first `free` (now) that differ, plus any free chapter that went. */
  freeTouched: number[];
}

const wordsOf = (body: string) => body.split(/\s+/).filter((w) => w && w !== "---");

/** About how many words differ: trim the shared start and end, then compare what's left as bags of words. */
export function changedWords(a: string[], b: string[]): number {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const left = new Map<string, number>();
  for (let i = s; i < a.length - e; i++) left.set(a[i], (left.get(a[i]) ?? 0) + 1);
  let onlyB = 0;
  for (let i = s; i < b.length - e; i++) {
    const n = left.get(b[i]) ?? 0;
    if (n > 0) left.set(b[i], n - 1); else onlyB++;
  }
  let onlyA = 0;
  for (const n of left.values()) onlyA += n;
  return Math.max(onlyA, onlyB);
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((w, i) => w === b[i]);

/** The old places that changed order: everything outside the longest run kept in order. */
function movedOf(seq: number[]): Set<number> {
  const tails: number[] = [], tailAt: number[] = [], prev: (number | null)[] = [];
  seq.forEach((v, k) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (tails[m] < v) lo = m + 1; else hi = m; }
    tails[lo] = v; tailAt[lo] = k;
    prev[k] = lo ? tailAt[lo - 1] : null;
  });
  const keep = new Set<number>();
  let k: number | null = tailAt.length ? tailAt[tailAt.length - 1] : null;
  while (k !== null) { keep.add(seq[k]); k = prev[k]; }
  return new Set(seq.filter((v) => !keep.has(v)));
}

export function compareEditions(earlierMd: string, nowMd: string, free = 1): EditionComparison {
  const old = parseManuscript(earlierMd).chapters.map((c) => ({ title: c.title, w: wordsOf(c.body) }));
  const cur = parseManuscript(nowMd).chapters.map((c) => ({ title: c.title, w: wordsOf(c.body) }));
  const byNew = new Map<number, number>();
  const usedOld = new Set<number>();
  const pair = (i: number, j: number) => { byNew.set(j, i); usedOld.add(i); };
  cur.forEach((c, j) => {
    const i = old.findIndex((o, k) => o.title === c.title && !usedOld.has(k));
    if (i >= 0) pair(i, j);
  });
  cur.forEach((c, j) => {
    if (byNew.has(j)) return;
    const i = old.findIndex((o, k) => !usedOld.has(k) && same(o.w, c.w));
    if (i >= 0) pair(i, j);
  });
  cur.forEach((c, j) => {
    if (byNew.has(j) || j >= old.length || usedOld.has(j)) return;
    const o = old[j];
    if (1 - changedWords(o.w, c.w) / Math.max(o.w.length, c.w.length, 1) >= 0.5) pair(j, j);
  });
  const moved = movedOf([...byNew.entries()].sort((a, b) => a[0] - b[0]).map(([, i]) => i));
  const counts: Record<EditionChange, number> = { new: 0, gone: 0, renamed: 0, reworded: 0, moved: 0, same: 0 };
  const rows: EditionRow[] = cur.map((c, j) => {
    const i = byNew.get(j);
    if (i === undefined) return { position: j + 1, title: c.title, kinds: ["new"], words: c.w.length };
    const o = old[i];
    const kinds: EditionChange[] = [];
    if (o.title !== c.title) kinds.push("renamed");
    let changed: number | undefined;
    if (!same(o.w, c.w)) { kinds.push("reworded"); changed = changedWords(o.w, c.w); }
    if (moved.has(i)) kinds.push("moved");
    if (!kinds.length && i === j) kinds.push("same");
    const row: EditionRow = { position: j + 1, title: c.title, kinds, words: c.w.length, was: { position: i + 1, title: o.title, words: o.w.length } };
    if (changed !== undefined) row.changed = changed;
    return row;
  });
  old.forEach((o, i) => {
    if (!usedOld.has(i)) rows.push({ position: i + 1, title: o.title, kinds: ["gone"], words: o.w.length });
  });
  for (const r of rows) for (const k of r.kinds) counts[k]++;
  const f = Math.max(1, Math.min(free || 1, Math.max(cur.length, 1)));
  const touched = new Set<number>();
  for (const r of rows) {
    if (r.kinds.includes("gone")) { if (r.position <= f) touched.add(r.position); }
    else if (r.position <= f && !(r.kinds.length === 1 && r.kinds[0] === "same")) touched.add(r.position);
  }
  const sum = (xs: { w: string[] }[]) => xs.reduce((s, x) => s + x.w.length, 0);
  return { rows, counts, before: { chapters: old.length, words: sum(old) }, now: { chapters: cur.length, words: sum(cur) },
    freeTouched: [...touched].sort((a, b) => a - b) };
}

const n = (v: number) => v.toLocaleString("en-GB");
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v === 1 ? one : many}`;

/** One plain line per chapter that differs (titles and counts only). */
export function editionRowLine(r: EditionRow): string {
  if (r.kinds[0] === "new") return `Chapter ${r.position} “${r.title}” is new (${plural(r.words, "word")}).`;
  if (r.kinds[0] === "gone") return `Chapter ${r.position} “${r.title}” is gone (it had ${plural(r.words, "word")}).`;
  const bits: string[] = [];
  if (r.kinds.includes("renamed")) bits.push(`renamed from “${r.was!.title}”`);
  if (r.kinds.includes("reworded")) bits.push(`reworded: ${plural(r.was!.words, "word")} → ${n(r.words)}, about ${plural(r.changed ?? 0, "word")} changed`);
  if (r.kinds.includes("moved")) bits.push(`moved from chapter ${r.was!.position}`);
  else if (r.was && r.was.position !== r.position) bits.push(`was chapter ${r.was.position}`);
  return `Chapter ${r.position} “${r.title}”: ${bits.join("; ")}.`;
}

export function editionSummary(c: EditionComparison): string {
  const diff = c.rows.filter((r) => !(r.kinds.length === 1 && r.kinds[0] === "same"));
  const head = `That edition had ${plural(c.before.chapters, "chapter")} (${plural(c.before.words, "word")}); the work now has ${plural(c.now.chapters, "chapter")} (${plural(c.now.words, "word")}).`;
  if (!diff.length) return `${head} The chapters are the same, word for word.`;
  const bits = (["new", "gone", "renamed", "reworded", "moved"] as const).filter((k) => c.counts[k]).map((k) => `${c.counts[k]} ${k}`);
  return `${head} Since then: ${bits.join(", ")}.`;
}

export function freeLine(c: EditionComparison, free: number): string {
  const what = free > 1 ? `the first ${free} chapters` : "chapter one";
  return c.freeTouched.length
    ? `What readers get free (${what}) changes: chapter${c.freeTouched.length > 1 ? "s" : ""} ${c.freeTouched.join(", ")}.`
    : `What readers get free (${what}) is unchanged.`;
}

/** The edition (.md) inside a "Send to Chainline" zip, which is stored (uncompressed). Null if not found or compressed. */
export function editionFromZip(bytes: Uint8Array): string | null {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  let p = 0;
  while (p + 30 <= bytes.length && dv.getUint32(p, true) === 0x04034b50) {
    const method = dv.getUint16(p + 8, true);
    const size = dv.getUint32(p + 18, true);
    const nameLen = dv.getUint16(p + 26, true);
    const extra = dv.getUint16(p + 28, true);
    const name = dec.decode(bytes.subarray(p + 30, p + 30 + nameLen));
    const start = p + 30 + nameLen + extra;
    if (start + size > bytes.length) return null;
    if (name.endsWith(".md") && !name.includes("/")) return method === 0 ? dec.decode(bytes.subarray(start, start + size)) : null;
    p = start + size;
  }
  return null;
}
