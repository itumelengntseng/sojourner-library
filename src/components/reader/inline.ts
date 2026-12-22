/* Inline Markdown → styled runs → word/space segments, with word indexes that match the
   parser's word counts exactly (same tokenizer on the same stripped text). */
const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

export interface Run { text: string; em?: boolean; strong?: boolean }
export interface Segment { text: string; em?: boolean; strong?: boolean; word?: number }

const INLINE = /\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|\[([^\]]*)\]\([^)]*\)|!\[[^\]]*\]\([^)]*\)|\[\^[^\]]+\]|<[^>]+>|`([^`]*)`/g;

const clean = (s: string) => s.replace(/[*_~`]+/g, "");

export function inlineRuns(text: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > last) runs.push({ text: clean(text.slice(last, m.index)) });
    if (m[1] ?? m[2]) runs.push({ text: clean(m[1] ?? m[2]), strong: true });
    else if (m[3] ?? m[4]) runs.push({ text: clean(m[3] ?? m[4]), em: true });
    else if (m[5] !== undefined) runs.push({ text: clean(m[5]) });
    else if (m[6] !== undefined) runs.push({ text: m[6] });
    else runs.push({ text: " " }); // images, footnote refs, html tags
    last = m.index! + m[0].length;
  }
  if (last < text.length) runs.push({ text: clean(text.slice(last)) });
  return runs.filter((r) => r.text.length > 0);
}

/** Split runs into word and non-word segments; words get chapter-relative indexes from `start`. */
export function segments(text: string, start: number): Segment[] {
  const out: Segment[] = [];
  let w = start;
  for (const r of inlineRuns(text)) {
    let last = 0;
    for (const m of r.text.matchAll(WORD_RE)) {
      if (m.index! > last) out.push({ text: r.text.slice(last, m.index), em: r.em, strong: r.strong });
      out.push({ text: m[0], em: r.em, strong: r.strong, word: w++ });
      last = m.index! + m[0].length;
    }
    if (last < r.text.length) out.push({ text: r.text.slice(last), em: r.em, strong: r.strong });
  }
  return out;
}
