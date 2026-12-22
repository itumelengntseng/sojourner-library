import matter from "gray-matter";
import type { Block, Category, Chapter, Manuscript, ManuscriptMeta, ManuscriptSummary } from "./types";
import { countWords } from "./words";

const CATEGORIES: Category[] = ["sojourner", "queenpin", "atlas", "witnesses", "drafts"];

export class ManuscriptFormatError extends Error {}

export function parseMeta(data: Record<string, unknown>): ManuscriptMeta {
  const str = (k: string) => (typeof data[k] === "string" ? (data[k] as string).trim() : undefined);
  const title = str("title");
  const work = str("work");
  const category = str("category") as Category | undefined;
  if (!title) throw new ManuscriptFormatError("frontmatter: `title` is required");
  if (!work || !/^[a-z0-9][a-z0-9-]*$/.test(work))
    throw new ManuscriptFormatError("frontmatter: `work` is required (lowercase slug)");
  if (!category || !CATEGORIES.includes(category))
    throw new ManuscriptFormatError(`frontmatter: \`category\` must be one of ${CATEGORIES.join(", ")}`);
  const canon = str("canon_version");
  if (canon && canon !== "historical" && canon !== "composite")
    throw new ManuscriptFormatError("frontmatter: `canon_version` must be historical or composite");
  const vis = str("visibility") ?? (category === "drafts" ? "owner" : "all");
  if (vis !== "all" && vis !== "owner") throw new ManuscriptFormatError("frontmatter: `visibility` must be all or owner");
  const status = str("status") ?? "draft";
  if (!["placeholder", "draft", "complete"].includes(status))
    throw new ManuscriptFormatError("frontmatter: `status` must be placeholder, draft or complete");
  const order = Number(data.order ?? 0);
  return {
    title,
    work,
    series: str("series"),
    canon_version: canon as ManuscriptMeta["canon_version"],
    order: Number.isFinite(order) ? order : 0,
    category,
    visibility: vis,
    status: status as ManuscriptMeta["status"],
    synopsis: str("synopsis"),
  };
}

function toBlocks(body: string): { blocks: Block[]; words: number } {
  const blocks: Block[] = [];
  let words = 0;
  for (const raw of body.split(/\n\s*\n/)) {
    const chunk = raw.trim();
    if (!chunk) continue;
    if (/^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$/.test(chunk)) {
      blocks.push({ kind: "break" });
      continue;
    }
    const isQuote = chunk.split("\n").every((l) => /^\s{0,3}>/.test(l));
    const text = (isQuote ? chunk.replace(/^\s{0,3}>\s?/gm, "") : chunk).replace(/\s*\n\s*/g, " ");
    const wc = countWords(text);
    if (wc === 0) continue;
    blocks.push({ kind: isQuote ? "quote" : "p", text, wordStart: words, wordCount: wc });
    words += wc;
  }
  return { blocks, words };
}

export function splitChapters(body: string): Chapter[] {
  const lines = body.split(/\r?\n/);
  const sections: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } = { title: "Opening", lines: [] };
  for (const line of lines) {
    const m = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) {
      sections.push(current);
      current = { title: m[1], lines: [] };
    } else if (/^#\s+/.test(line)) {
      continue; // book-level title heading; ignored
    } else current.lines.push(line);
  }
  sections.push(current);
  const chapters: Chapter[] = [];
  sections.forEach((s, i) => {
    const { blocks, words } = toBlocks(s.lines.join("\n"));
    if (i === 0 && words === 0) return; // empty preamble
    chapters.push({ index: chapters.length, title: s.title, wordCount: words, blocks });
  });
  return chapters;
}

export function manuscriptKey(meta: Pick<ManuscriptMeta, "work" | "canon_version">): string {
  return meta.canon_version ? `${meta.work}@${meta.canon_version}` : meta.work;
}

export function parseManuscript(source: string): Manuscript {
  const { data, content } = matter(source);
  const meta = parseMeta(data);
  const chapters = splitChapters(content);
  return {
    key: manuscriptKey(meta),
    meta,
    chapters,
    wordCount: chapters.reduce((n, c) => n + c.wordCount, 0),
  };
}

export function summarize(m: Manuscript): ManuscriptSummary {
  return {
    key: m.key,
    meta: m.meta,
    wordCount: m.wordCount,
    chapters: m.chapters.map(({ index, title, wordCount }) => ({ index, title, wordCount })),
  };
}
