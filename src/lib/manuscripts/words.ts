const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

/** Remove Markdown/HTML syntax so only readable words remain. */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\^[^\]]+\]/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/[*_~`]+/g, "");
}

/** Exact count of words in already-plain text. */
export function countPlainWords(text: string): number {
  const m = text.match(WORD_RE);
  return m ? m.length : 0;
}

export function countWords(markdown: string): number {
  return countPlainWords(stripMarkdown(markdown));
}

/** Split plain text into word tokens (used by the reader to map offsets). */
export function tokenize(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}
