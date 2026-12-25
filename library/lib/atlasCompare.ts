// L52: a backup's family wall and timeline against the copies in use. Names and counts only:
// which people, places and events were added, are gone or were renamed, and how many others
// changed in some other way (relations, dates, notes), never what the change was. Pure, so it is
// unit-tested; it runs in the browser on a backup the Keeper picks, and nothing is uploaded or saved.
import { coerceLineage, coerceTimeline } from "./atlas";
import type { Lineage } from "./lineage";
import type { Timeline } from "./timeline";

/** One entry: its id, its name (an event's title), and a fingerprint of everything else (no text of it). */
export interface AtlasEntry { id: string; name: string; fp: string }
export type AtlasPart = "people" | "places" | "events";
export const ATLAS_PARTS: AtlasPart[] = ["people", "places", "events"];
export type AtlasDigest = Record<AtlasPart, AtlasEntry[]>;

/** A short fingerprint (FNV-1a, 32 bit) of an entry, so the page carries no notes or relations. */
export function fingerprint(v: unknown): string {
  const s = JSON.stringify(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

const peopleDigest = (l: Lineage): AtlasEntry[] => l.people.map((p) => ({ id: p.id, name: p.name, fp: fingerprint(p) }));
const timelineDigest = (t: Timeline): Pick<AtlasDigest, "places" | "events"> => ({
  places: t.places.map((p) => ({ id: p.id, name: p.name, fp: fingerprint(p) })),
  events: t.events.map((e) => ({ id: e.id, name: e.title, fp: fingerprint(e) })),
});

/** The digest of the copies in use (made on the server page, owner-only). */
export function atlasDigest(lineage: Lineage, timeline: Timeline): AtlasDigest {
  // Read through the same shape check as a backup's copy, so both sides are fingerprinted alike.
  const l = coerceLineage(lineage), t = coerceTimeline(timeline);
  return { people: peopleDigest(l.ok ? l.value : lineage), ...timelineDigest(t.ok ? t.value : timeline) };
}

/** The digest of a backup's atlas/lineage.json and atlas/timeline.json text, read the same way the library reads a
 *  stored copy. A part whose file is missing or doesn't check out is left out (it can't be compared). */
export function backupAtlasDigest(lineageText: string | null, timelineText: string | null): Partial<AtlasDigest> {
  const out: Partial<AtlasDigest> = {};
  const parse = (t: string | null): unknown => { if (t === null) return undefined; try { return JSON.parse(t); } catch { return undefined; } };
  const l = parse(lineageText), t = parse(timelineText);
  if (l !== undefined) { const c = coerceLineage(l); if (c.ok) out.people = peopleDigest(c.value); }
  if (t !== undefined) { const c = coerceTimeline(t); if (c.ok) Object.assign(out, timelineDigest(c.value)); }
  return out;
}

export interface AtlasDiffRow {
  part: AtlasPart;
  /** false when the backup's copy couldn't be read, so nothing is said about it. */
  comparable: boolean;
  then: number;
  now: number;
  added: string[];
  gone: string[];
  renamed: { from: string; to: string }[];
  /** same id and name, changed otherwise (relations, dates, places, notes): a count only. */
  changed: number;
}
export interface AtlasDiff { rows: AtlasDiffRow[]; same: boolean }

/** L52/L53: two lists of entries by id: added, gone, renamed, and the names of those changed otherwise. */
export function diffEntries(old: AtlasEntry[], cur: AtlasEntry[]) {
  const was = new Map(old.map((e) => [e.id, e]));
  const ids = new Set(cur.map((e) => e.id));
  const added: string[] = [], renamed: { from: string; to: string }[] = [], changed: string[] = [];
  for (const e of cur) {
    const b = was.get(e.id);
    if (!b) { added.push(e.name); continue; }
    if (b.name !== e.name) renamed.push({ from: b.name, to: e.name });
    else if (b.fp !== e.fp) changed.push(e.name);
  }
  const gone = old.filter((e) => !ids.has(e.id)).map((e) => e.name);
  return { then: old.length, now: cur.length, added, gone, renamed, changed };
}

export function compareAtlas(backup: Partial<AtlasDigest>, now: AtlasDigest): AtlasDiff {
  const rows = ATLAS_PARTS.map((part): AtlasDiffRow => {
    const cur = now[part], old = backup[part];
    if (!old) return { part, comparable: false, then: 0, now: cur.length, added: [], gone: [], renamed: [], changed: 0 };
    const d = diffEntries(old, cur);
    return { part, comparable: true, ...d, changed: d.changed.length };
  });
  const same = rows.every((r) => r.comparable && !r.added.length && !r.gone.length && !r.renamed.length && !r.changed);
  return { rows, same };
}

const NOUN: Record<AtlasPart, [string, string]> = { people: ["person", "people"], places: ["place", "places"], events: ["event", "events"] };
const count = (part: AtlasPart, v: number) => `${v.toLocaleString("en-GB")} ${NOUN[part][v === 1 ? 0 : 1]}`;
const MAX_NAMES = 8;
export const names = (list: string[]) => list.length <= MAX_NAMES ? list.join(", ") : `${list.slice(0, MAX_NAMES).join(", ")} and ${list.length - MAX_NAMES} more`;

export function atlasDiffHeadline(d: AtlasDiff): string {
  const all = d.rows.map((r) => count(r.part, r.now)).join(", ");
  if (d.same) return `The family wall and timeline match the copies in use (${all}).`;
  if (d.rows.every((r) => !r.comparable)) return "The family wall and timeline in this backup can't be compared: they don't read as the library's own.";
  return `The family wall and timeline have changed since this backup. In use now: ${all}.`;
}

/** One line for a part that differs (or couldn't be read); null for a part that matches. */
export function atlasDiffLine(r: AtlasDiffRow): string | null {
  const label = r.part === "people" ? "The family wall" : r.part === "places" ? "The timeline's places" : "The timeline's events";
  if (!r.comparable) return `${label}: this backup's copy doesn't read as the library's own, so it can't be compared.`;
  const bits = [
    r.added.length && `added ${names(r.added)}`,
    r.gone.length && `gone ${names(r.gone)}`,
    r.renamed.length && `renamed ${names(r.renamed.map((x) => `${x.from} → ${x.to}`))}`,
    r.changed && `${r.changed} other${r.changed === 1 ? "" : "s"} changed`,
  ].filter(Boolean);
  if (!bits.length) return null;
  return `${label}: then ${count(r.part, r.then)}, now ${count(r.part, r.now)} · ${bits.join(" · ")}.`;
}
