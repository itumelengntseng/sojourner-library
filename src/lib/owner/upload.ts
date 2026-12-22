import { ManuscriptFormatError, parseManuscript, summarize } from "../manuscripts/parse";
import type { ManuscriptSummary } from "../manuscripts/types";

export const MAX_MANUSCRIPT_BYTES = 5 * 1024 * 1024;

export type UploadCheck =
  | { ok: true; summary: ManuscriptSummary; storagePath: string; text: string }
  | { ok: false; error: string };

/** Validates an uploaded Markdown manuscript before it is shelved. Pure; unit-tested. */
export function checkUpload(filename: string, text: string, bytes = new TextEncoder().encode(text).length): UploadCheck {
  if (!/\.(md|markdown)$/i.test(filename)) return { ok: false, error: "Manuscripts must be Markdown files (.md)." };
  if (bytes > MAX_MANUSCRIPT_BYTES) return { ok: false, error: "That file is larger than 5 MB." };
  if (!text.trimStart().startsWith("---")) return { ok: false, error: "The file needs frontmatter (title, work, category…) between --- lines at the top." };
  try {
    const m = parseManuscript(text);
    if (m.wordCount === 0) return { ok: false, error: "No text found under the frontmatter." };
    if (m.chapters.length === 0) return { ok: false, error: "No chapters found. Start each chapter with a line beginning “## ”." };
    return { ok: true, summary: summarize(m), storagePath: `${m.meta.category}/${m.key.replace("@", ".")}.md`, text };
  } catch (e) {
    if (e instanceof ManuscriptFormatError) return { ok: false, error: e.message };
    return { ok: false, error: "The frontmatter could not be read. Check the YAML between the --- lines." };
  }
}

export function normaliseEmail(e: string): string | null {
  const v = e.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}
