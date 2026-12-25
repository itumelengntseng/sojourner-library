// L53: a backup's halls and pitch kits against those in use. Names and counts only: halls added, gone
// or renamed (and how many changed otherwise), and which works' pitch kits changed since, aren't in the
// backup or are only in it; never a word of a kit or a hall's note. Pure, so it is unit-tested; it runs in
// the browser on a backup the Keeper picks, and nothing is uploaded or saved.
import { hallsFromRows, type HallRow } from "./catalogueRows";
import type { Hall } from "./catalogue";
import { kitFromRow, kitToRow, type KitRow, type PitchKit } from "./pitch";
import { diffEntries, fingerprint, names, type AtlasEntry } from "./atlasCompare";

export interface PartsDigest { halls: AtlasEntry[]; kits: AtlasEntry[] }

const hallEntries = (halls: Hall[]): AtlasEntry[] => halls.map((h) => ({ id: h.id, name: h.name, fp: fingerprint({ name: h.name, note: h.note ?? "" }) }));
const kitEntries = (kits: PitchKit[], titles: Record<string, string>): AtlasEntry[] =>
  kits.map((k) => ({ id: k.slug, name: titles[k.slug] ?? k.slug, fp: fingerprint(kitFromRow(kitToRow(k))) }));

/** The halls and pitch kits in use, as the backup would hold them: the library's halls (the placeholder hall until
 *  any is named) and the kits the library keeps (in preview, the file kits). Titles name each kit's work. */
export function partsDigest(halls: Hall[], kits: PitchKit[], titles: Record<string, string>): PartsDigest {
  return { halls: hallEntries(halls), kits: kitEntries(kits, titles) };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A backup's library/halls.json and library/pitch-kits.json, read as the library reads its own rows (a preview
 *  backup holds the files' shapes, a library one the tables' rows). A file missing or not a list is left out. */
export function backupPartsDigest(hallsText: string | null, kitsText: string | null, titles: Record<string, string>): Partial<PartsDigest> {
  const parse = (t: string | null): unknown => { if (t === null) return undefined; try { return JSON.parse(t); } catch { return undefined; } };
  const out: Partial<PartsDigest> = {};
  const h = parse(hallsText), k = parse(kitsText);
  if (Array.isArray(h) && h.every((r) => isObj(r) && typeof r.id === "string" && typeof r.name === "string")) {
    out.halls = hallEntries(hallsFromRows(h as unknown as HallRow[]));
  }
  if (Array.isArray(k) && k.every((r) => isObj(r) && (typeof r.work_slug === "string" || typeof r.slug === "string"))) {
    const kits = (k as Record<string, unknown>[]).map((r) => typeof r.work_slug === "string" ? kitFromRow(r as unknown as KitRow) : kitFromRow(kitToRow(r as unknown as PitchKit)));
    out.kits = kitEntries(kits, titles);
  }
  return out;
}

export interface PartsRow {
  part: "halls" | "kits";
  comparable: boolean;
  then: number;
  now: number;
  added: string[];
  gone: string[];
  renamed: { from: string; to: string }[];
  changed: string[];
}
export interface PartsDiff { rows: PartsRow[]; same: boolean }

export function compareParts(backup: Partial<PartsDigest>, now: PartsDigest): PartsDiff {
  const rows = (["halls", "kits"] as const).map((part): PartsRow => {
    const old = backup[part];
    if (!old) return { part, comparable: false, then: 0, now: now[part].length, added: [], gone: [], renamed: [], changed: [] };
    // A kit is named by its work's title now, so a work renamed since doesn't read as a changed kit.
    const title = new Map(now[part].map((e) => [e.id, e.name]));
    const was = part === "kits" ? old.map((e) => ({ ...e, name: title.get(e.id) ?? e.name })) : old;
    return { part, comparable: true, ...diffEntries(was, now[part]) };
  });
  return { rows, same: rows.every((r) => r.comparable && !r.added.length && !r.gone.length && !r.renamed.length && !r.changed.length) };
}

const halls = (n: number) => `${n.toLocaleString("en-GB")} hall${n === 1 ? "" : "s"}`;
const kits = (n: number) => `${n.toLocaleString("en-GB")} pitch kit${n === 1 ? "" : "s"}`;

export function partsHeadline(d: PartsDiff): string {
  const [h, k] = d.rows;
  const all = `${halls(h.now)}, ${kits(k.now)}`;
  if (d.same) return `The halls and pitch kits match those in use (${all}).`;
  if (d.rows.every((r) => !r.comparable)) return "The halls and pitch kits in this backup can't be compared: they don't read as the library's own.";
  return `The halls and pitch kits have changed since this backup. In use now: ${all}.`;
}

/** One line for a part that differs (or couldn't be read); null when it matches. */
export function partsLine(r: PartsRow): string | null {
  if (r.part === "halls") {
    if (!r.comparable) return "The halls: this backup's copy doesn't read as the library's own, so it can't be compared.";
    const bits = [r.added.length && `added ${names(r.added)}`, r.gone.length && `gone ${names(r.gone)}`,
      r.renamed.length && `renamed ${names(r.renamed.map((x) => `${x.from} → ${x.to}`))}`,
      r.changed.length && `${r.changed.length} other${r.changed.length === 1 ? "" : "s"} changed`].filter(Boolean);
    return bits.length ? `The halls: then ${halls(r.then)}, now ${halls(r.now)} · ${bits.join(" · ")}.` : null;
  }
  if (!r.comparable) return "The pitch kits: this backup's copy doesn't read as the library's own, so it can't be compared.";
  const bits = [r.changed.length && `changed since: ${names(r.changed)}`, r.added.length && `not in this backup: ${names(r.added)}`,
    r.gone.length && `only in this backup: ${names(r.gone)}`].filter(Boolean);
  return bits.length ? `The pitch kits: then ${kits(r.then)}, now ${kits(r.now)} · ${bits.join(" · ")}.` : null;
}

// ── L55: a pitch kit from a backup, into that work's kit editor ──

export interface KitToRestore { slug: string; title: string; state: "changed" | "not in use" }

/** The backup's kits that differ from those in use (changed since) or that aren't in use now, by work address
 *  and title only. Each can go to its work's kit editor, where the editor's checks run before anything is saved. */
export function kitsToRestore(backup: Partial<PartsDigest>, now: PartsDigest): KitToRestore[] {
  if (!backup.kits) return [];
  const cur = new Map(now.kits.map((e) => [e.id, e]));
  const out: KitToRestore[] = [];
  for (const e of backup.kits) {
    const c = cur.get(e.id);
    if (!c) out.push({ slug: e.id, title: e.name, state: "not in use" });
    else if (c.fp !== e.fp) out.push({ slug: e.id, title: c.name, state: "changed" });
  }
  return out;
}
