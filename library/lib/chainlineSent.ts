// L5: the Writer's Room remembers, per browser, when each work was last sent to Chainline
// and with which card, so the next send starts from the same colour, subtitle, blurb and
// free chapters. Kept per browser like "Last backed up" (C35) — no new table.
import { BLURB_MAX, DEFAULT_COLOUR, SUBTITLE_MAX } from "./chainlineCard";
import { DESK_TIME_ZONE } from "./loanDesk";

export const SENT_KEY_PREFIX = "soj:chainline-sent:";
export const sentKey = (slug: string) => SENT_KEY_PREFIX + slug;

export interface SentCard { at: number; colour: string; subtitle: string; blurb: string; free: number }

/** A stored send, or null if missing, unreadable or impossible. Fields are clamped to what the form allows. */
export function parseSent(raw: string | null | undefined, now: number, chapters: number): SentCard | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const at = Number(o.at);
  if (!Number.isFinite(at) || at <= 0 || at > now + 60_000) return null;
  const colour = typeof o.colour === "string" && /^#[0-9a-fA-F]{6}$/.test(o.colour) ? o.colour.toLowerCase() : DEFAULT_COLOUR;
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  const free = Math.min(Math.max(Math.floor(Number(o.free)) || 1, 1), Math.max(chapters, 1));
  return { at: Math.floor(at), colour, subtitle: text(o.subtitle, SUBTITLE_MAX), blurb: text(o.blurb, BLURB_MAX), free };
}

export function sentNote(sent: SentCard | null): string {
  if (!sent) return "Not sent to Chainline from this browser yet.";
  const when = new Date(sent.at).toLocaleString("en-ZA", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: DESK_TIME_ZONE });
  return `Last sent to Chainline ${when} (from this browser); the card below is the one you sent.`;
}

// L9: per browser, the colour last sent for each series, so a series' books look of a piece on
// Chainline's shelf. One entry per series (trimmed, case and spacing folded).
export const SERIES_KEY_PREFIX = "soj:chainline-series:";
export function seriesKey(series: string | null | undefined): string | null {
  const s = (series ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return s ? SERIES_KEY_PREFIX + s : null;
}

export interface SeriesColour { at: number; slug: string; title: string; colour: string }

/** A stored series colour, or null if missing, unreadable or impossible. */
export function parseSeriesColour(raw: string | null | undefined, now: number): SeriesColour | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const at = Number(o.at);
  if (!Number.isFinite(at) || at <= 0 || at > now + 60_000) return null;
  if (typeof o.colour !== "string" || !/^#[0-9a-fA-F]{6}$/.test(o.colour)) return null;
  if (typeof o.slug !== "string" || !o.slug || typeof o.title !== "string") return null;
  return { at: Math.floor(at), slug: o.slug, title: o.title.slice(0, 200), colour: o.colour.toLowerCase() };
}

/** Offer the series colour only when it came from another work in the series and differs from the form's colour. */
export function seriesOffer(last: SeriesColour | null, slug: string, colour: string): SeriesColour | null {
  if (!last || last.slug === slug) return null;
  return last.colour === colour.toLowerCase() ? null : last;
}
