// L1: "Send to Chainline" — one zip holding the edition (the same Markdown as "Download Markdown")
// and a book.json card for Chainline's shelf, so Chainline's import takes both in one step.
// The Library never talks to Chainline: the zip is the only road between the two houses.
import { AUTHOR } from "./site";
import { exportFilename, manuscriptMarkdown, type ExportWork } from "./manuscriptExport";
import type { ZipEntry } from "./zip";

export interface CardWork extends ExportWork { series?: string | null; description?: string; isPlaceholder?: boolean;
  /** L4: the author's glossary; travels as glossary.json when it has words. */
  glossary?: Record<string, string> }
export interface CardOptions { colour: string; subtitle: string; blurb: string; freeChapters: number }

export const DEFAULT_COLOUR = "#121212";
export const SUBTITLE_MAX = 120;
export const BLURB_MAX = 600;

const clean = (s: string | null | undefined, max: number) => (s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

/** The card's settings from the "Send to Chainline" form, each checked; anything odd falls back to a safe default. */
export function cardOptions(q: URLSearchParams, w: CardWork): CardOptions {
  const shelved = w.chapters.filter((c) => !c.archived).length;
  const colour = (q.get("colour") ?? "").trim();
  const free = Number.parseInt(q.get("free") ?? "", 10);
  return {
    colour: /^#[0-9a-fA-F]{6}$/.test(colour) ? colour.toLowerCase() : DEFAULT_COLOUR,
    subtitle: clean(q.get("subtitle"), SUBTITLE_MAX),
    blurb: clean(q.has("blurb") ? q.get("blurb") : w.description, BLURB_MAX),
    freeChapters: Number.isFinite(free) ? Math.min(Math.max(free, 1), Math.max(shelved, 1)) : 1,
  };
}

export function chainlineCard(w: CardWork, o: CardOptions, sentAt: Date) {
  const author = (w.author ?? "").includes(AUTHOR) ? w.author : AUTHOR;
  return {
    title: w.title,
    subtitle: o.subtitle,
    author,
    kind: "book",
    colour: o.colour,
    series: w.series ?? null,
    blurb: o.blurb,
    blurb_status: o.blurb ? "from the Library" : "yours to write",
    free_chapters: o.freeChapters,
    placeholder: Boolean(w.isPlaceholder),
    sent_from: "the Library",
    sent: sentAt.toISOString(),
  };
}

export function chainlineFilename(slug: string, sentAt: Date): string {
  return `${slug.replace(/[^a-z0-9-]/g, "") || "work"}-for-chainline-${sentAt.toISOString().slice(0, 10)}.zip`;
}

/** The two files: the edition and its card. Set-aside chapters never travel. */
export function chainlineEntries(w: CardWork, o: CardOptions, sentAt: Date): ZipEntry[] {
  return [
    { name: exportFilename(w.slug, "shelved", sentAt), data: manuscriptMarkdown(w, "shelved", sentAt) },
    { name: "book.json", data: JSON.stringify(chainlineCard(w, o, sentAt), null, 1) + "\n" },
    ...(w.glossary && Object.keys(w.glossary).length ? [{ name: "glossary.json", data: JSON.stringify({ from: "the Library", words: w.glossary }, null, 1) + "\n" }] : []),
  ];
}

/** L7: the title ink Chainline's shelf puts on a book's colour (white or near-black, whichever reads better),
 *  the same rule as the room's `inkOn()`, so the Writer's Room preview matches the shelf. */
export function cardInk(hex: string): "#fff" | "#111" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  const [r, g, b] = m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) : [0, 0, 0];
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0575 ? "#fff" : "#111";
}

const lumOf = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  const [r, g, b] = m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) : [0, 0, 0];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** L8: how well Chainline's chosen ink reads on a colour (WCAG contrast ratio, 1–21). */
export function cardContrast(hex: string): number {
  const field = lumOf(/^#[0-9a-f]{6}$/i.test(hex) ? hex : DEFAULT_COLOUR);
  const ink = lumOf(cardInk(hex) === "#fff" ? "#ffffff" : "#111111");
  const [hi, lo] = field > ink ? [field, ink] : [ink, field];
  return (hi + 0.05) / (lo + 0.05);
}

/** L8: the shelf sets the subtitle in small type (13px), which needs 4.5:1 to read comfortably.
 *  Says so when the chosen colour falls short; nothing when it reads well or there is no subtitle. */
export function subtitleWarning(hex: string, subtitle: string): string | null {
  if (!subtitle.trim()) return null;
  const r = cardContrast(hex);
  return r < 4.5 ? `The subtitle may be hard to read on this colour (${(Math.floor(r * 10) / 10).toFixed(1)}:1 — small type needs 4.5:1). A little lighter or darker reads better.` : null;
}
