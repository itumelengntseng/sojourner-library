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
export interface FindResult { hits: FindHit[]; found: number; times: number }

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
  return { hits: all.slice(0, shown), found: all.length, times };
}

/** What the reading room says above the results. */
export function findSummary(query: string, r: FindResult): string {
  const q = `“${query.split(/\s+/).filter(Boolean).join(" ")}”`;
  if (!r.found) return `${q} isn't in this work.`;
  const chapters = new Set(r.hits.map((h) => h.position)).size;
  const more = r.found > r.hits.length ? `; the first ${r.hits.length} are below` : "";
  return `${q} is in ${r.found} paragraph${r.found === 1 ? "" : "s"}${r.found > r.hits.length ? "" : ` across ${chapters} chapter${chapters === 1 ? "" : "s"}`}${more}.`;
}
