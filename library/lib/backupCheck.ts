// L49: check a "Back up everything" zip (C31) in the browser before trusting it: does it read back whole,
// how many works, chapters and words it holds, and would each manuscript shelve again. Titles and counts
// only, never chapter text. Pure, so it is unit-tested; nothing is uploaded or saved.
import { parseManuscript, type ShelvedWork } from "./manuscript";
import { crc32 } from "./zip";
import { backupAtlasDigest, type AtlasDigest } from "./atlasCompare";
import { backupPartsDigest, type PartsDigest } from "./backupParts";

export interface ZipFile { name: string; data: Uint8Array }

/** Reads a stored (uncompressed) zip, as zipStored() writes it, checking every file's CRC. */
export function readStoredZip(bytes: Uint8Array): { files: ZipFile[] } | { error: string } {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return { error: "This isn't a zip file." };
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const files: ZipFile[] = [];
  let p = 0;
  while (p + 4 <= bytes.length && dv.getUint32(p, true) === 0x04034b50) {
    if (p + 30 > bytes.length) return { error: "This backup is cut short." };
    const flags = dv.getUint16(p + 6, true), method = dv.getUint16(p + 8, true);
    const crc = dv.getUint32(p + 14, true), size = dv.getUint32(p + 18, true);
    const nameLen = dv.getUint16(p + 26, true), extra = dv.getUint16(p + 28, true);
    const start = p + 30 + nameLen + extra;
    if (start + size > bytes.length) return { error: "This backup is cut short." };
    if (method !== 0 || flags & 0x8) return { error: "This zip was made or re-packed by another program, so it isn't the Library's backup as downloaded. Use the original file." };
    const name = dec.decode(bytes.subarray(p + 30, p + 30 + nameLen));
    const data = bytes.subarray(start, start + size);
    if (crc32(data) !== crc) return { error: `This backup is damaged (${name} doesn't read back whole). Download a new one.` };
    files.push({ name, data });
    p = start + size;
  }
  if (p + 4 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) return { error: files.length ? "This backup is cut short." : "This zip holds nothing this can read." };
  return { files };
}

export interface BackupWork { file: string; title: string; chapters: number; words: number; placeholder: boolean; problems: string[];
  /** L50: each chapter's title and word count, to compare with the shelves (no text). */
  parts?: { title: string; words: number }[] }
export interface BackupReport {
  ok: boolean;
  error?: string;
  exported?: string;
  works: BackupWork[];
  setAside: { file: string; chapters: number }[];
  /** library/*.json and atlas/*.json: present and readable, missing, or unreadable. */
  extras: { name: string; state: "ok" | "missing" | "unreadable"; count?: number }[];
  /** L52: the backup's family wall and timeline as names and fingerprints (no notes or relations), to compare with the copies in use. */
  atlas?: Partial<AtlasDigest>;
  /** L53: the backup's halls and pitch kits as names and fingerprints (never a kit's words or a hall's note). */
  parts?: Partial<PartsDigest>;
}

const EXTRAS = ["library/works.json", "library/halls.json", "library/pitch-kits.json", "atlas/lineage.json", "atlas/timeline.json"];

export function checkBackup(bytes: Uint8Array): BackupReport {
  const z = readStoredZip(bytes);
  if ("error" in z) return { ok: false, error: z.error, works: [], setAside: [], extras: [] };
  const dec = new TextDecoder("utf-8", { fatal: true });
  const by = new Map(z.files.map((f) => [f.name, f.data]));
  const readme = by.get("README.txt");
  if (!readme || !z.files.some((f) => f.name.startsWith("manuscripts/"))) {
    return { ok: false, error: "This zip isn't a Library backup: it has no README.txt and manuscripts/ folder.", works: [], setAside: [], extras: [] };
  }
  const text = (d: Uint8Array): string | null => { try { return dec.decode(d); } catch { return null; } };
  const exported = /Exported (\S+?)\.?$/m.exec(text(readme) ?? "")?.[1];
  const works: BackupWork[] = [], setAside: BackupReport["setAside"] = [];
  for (const f of z.files.filter((f) => /^manuscripts\/[^/]+\.md$/.test(f.name))) {
    const md = text(f.data);
    const parsed = md === null ? null : parseManuscript(md);
    if (f.name.endsWith("-set-aside.md")) { setAside.push({ file: f.name, chapters: parsed?.chapters.length ?? 0 }); continue; }
    const problems: string[] = [];
    if (md === null || !parsed) problems.push("isn't readable text");
    else {
      if (!parsed.chapters.length) problems.push("has no chapters");
      if (!parsed.title) problems.push("has no title line");
      problems.push(...parsed.warnings.filter((w) => !/has no text yet/.test(w)));
    }
    works.push({ file: f.name, title: parsed?.title ?? f.name.slice(12, -3), chapters: parsed?.chapters.length ?? 0, words: parsed?.words ?? 0,
      placeholder: !!parsed?.placeholderFile, problems, parts: (parsed?.chapters ?? []).map((c) => ({ title: c.title, words: c.words })) });
  }
  const extras: BackupReport["extras"] = EXTRAS.map((name) => {
    const d = by.get(name);
    if (!d) return { name, state: "missing" };
    try {
      const v = JSON.parse(text(d) ?? "");
      const count = Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : undefined;
      return { name, state: "ok", ...(count !== undefined ? { count } : {}) };
    } catch { return { name, state: "unreadable" }; }
  });
  const ok = works.length > 0 && works.every((w) => !w.problems.length) && extras.every((x) => x.state === "ok");
  const raw = (name: string) => { const d = by.get(name); return d ? text(d) : null; };
  const atlas = backupAtlasDigest(raw("atlas/lineage.json"), raw("atlas/timeline.json"));
  // L53: a kit is named by its work's title in the backup's works list (or its manuscript), else its address
  const titles: Record<string, string> = {};
  for (const w of works) titles[w.file.replace(/^manuscripts\//, "").replace(/\.md$/, "")] = w.title;
  try {
    const list = JSON.parse(raw("library/works.json") ?? "[]");
    if (Array.isArray(list)) for (const w of list) if (w && typeof w.slug === "string" && typeof w.title === "string") titles[w.slug] = w.title;
  } catch { /* the extras line already says it doesn't read */ }
  const parts = backupPartsDigest(raw("library/halls.json"), raw("library/pitch-kits.json"), titles);
  return { ok, ...(exported ? { exported } : {}), works, setAside, extras, atlas, parts };
}

const n = (v: number) => v.toLocaleString("en-GB");

export function backupHeadline(r: BackupReport): string {
  if (r.error) return r.error;
  const ch = r.works.reduce((s, w) => s + w.chapters, 0), words = r.works.reduce((s, w) => s + w.words, 0);
  const when = r.exported ? ` made ${r.exported.slice(0, 10)}` : "";
  const sum = `${r.works.length} work${r.works.length === 1 ? "" : "s"}, ${n(ch)} chapter${ch === 1 ? "" : "s"}, ${n(words)} word${words === 1 ? "" : "s"}`;
  const aside = r.setAside.length ? `, and set-aside chapters for ${r.setAside.length} work${r.setAside.length === 1 ? "" : "s"}` : "";
  return r.ok ? `This backup${when} reads back whole: ${sum}${aside}. Every manuscript would shelve again.`
    : `This backup${when} reads back, but not all of it would restore: ${sum}${aside}.`;
}

export function backupWorkLine(w: BackupWork): string {
  const base = `${w.title}: ${n(w.chapters)} chapter${w.chapters === 1 ? "" : "s"}, ${n(w.words)} words${w.placeholder ? " (placeholder)" : ""}`;
  return w.problems.length ? `${base} — ${w.problems.join("; ")}.` : `${base}.`;
}

export function backupExtrasLine(r: BackupReport): string {
  const label: Record<string, string> = { "library/works.json": "the works list", "library/halls.json": "the halls", "library/pitch-kits.json": "the pitch kits",
    "atlas/lineage.json": "the family wall", "atlas/timeline.json": "the timeline" };
  const bad = r.extras.filter((x) => x.state !== "ok");
  return bad.length ? `Not usable: ${bad.map((x) => `${label[x.name]} (${x.state})`).join(", ")}.`
    : `Also in it, and readable: ${r.extras.map((x) => label[x.name]).join(", ")}.`;
}

// ── L50: the backup against the shelves as they stand ──

export interface ShelfDiffRow {
  slug: string;
  title: string;
  /** same: every chapter's title and words match; changed: they don't; missing: on the shelves, not in the backup;
   *  gone: in the backup, no longer on the shelves. */
  state: "same" | "changed" | "missing" | "gone";
  then?: { chapters: number; words: number };
  now?: { chapters: number; words: number };
  setAside?: boolean;
}
export interface ShelfDiff { rows: ShelfDiffRow[]; same: number; changed: number; missing: number; gone: number; upToDate: boolean }

/** Compares a checked backup with the shelves (every shelved work, set-aside works too; set-aside chapters left out,
 *  as the backup's main manuscript leaves them out). Titles and counts only. */
export function compareWithShelves(r: BackupReport, shelf: Record<string, ShelvedWork>): ShelfDiff {
  const inBackup = new Map(r.works.map((w) => [w.file.replace(/^manuscripts\//, "").replace(/\.md$/, ""), w]));
  const rows: ShelfDiffRow[] = [];
  for (const [slug, s] of Object.entries(shelf)) {
    const kept = [...s.chapters].filter((c) => !c.archived).sort((a, b) => a.position - b.position);
    const now = { chapters: kept.length, words: kept.reduce((t, c) => t + c.words, 0) };
    const b = inBackup.get(slug);
    inBackup.delete(slug);
    if (!b) { rows.push({ slug, title: s.title, state: "missing", now, ...(s.setAside ? { setAside: true } : {}) }); continue; }
    const parts = b.parts ?? [];
    const same = parts.length === kept.length && parts.every((p, i) => p.title === kept[i].title && p.words === kept[i].words);
    rows.push({ slug, title: s.title, state: same ? "same" : "changed", then: { chapters: b.chapters, words: b.words }, now, ...(s.setAside ? { setAside: true } : {}) });
  }
  for (const [slug, b] of inBackup) rows.push({ slug, title: b.title, state: "gone", then: { chapters: b.chapters, words: b.words } });
  const order = { changed: 0, missing: 1, gone: 2, same: 3 } as const;
  rows.sort((a, b) => order[a.state] - order[b.state] || a.title.localeCompare(b.title));
  const count = (st: ShelfDiffRow["state"]) => rows.filter((x) => x.state === st).length;
  const d = { rows, same: count("same"), changed: count("changed"), missing: count("missing"), gone: count("gone") };
  return { ...d, upToDate: d.changed === 0 && d.missing === 0 };
}

const cw = (x: { chapters: number; words: number }) => `${n(x.chapters)} chapter${x.chapters === 1 ? "" : "s"}, ${n(x.words)} word${x.words === 1 ? "" : "s"}`;

export function shelfDiffHeadline(d: ShelfDiff): string {
  if (!d.rows.length) return "There is nothing on the shelves to compare with.";
  if (d.upToDate) return `Against the shelves as they stand: every work matches this backup (${d.same} work${d.same === 1 ? "" : "s"})${d.gone ? `, and ${d.gone} in it ${d.gone === 1 ? "is" : "are"} no longer on the shelves` : ""}. No need to back up again.`;
  const parts = [d.changed && `${d.changed} changed since`, d.missing && `${d.missing} not in it`, d.same && `${d.same} unchanged`, d.gone && `${d.gone} no longer on the shelves`].filter(Boolean);
  return `Against the shelves as they stand: ${parts.join(", ")}. Back up again to keep the newer words.`;
}

export function shelfDiffLine(x: ShelfDiffRow): string {
  const aside = x.setAside ? " (set aside)" : "";
  if (x.state === "same") return `${x.title}${aside}: unchanged, ${cw(x.now!)}.`;
  if (x.state === "changed") return `${x.title}${aside}: changed since: then ${cw(x.then!)}; now ${cw(x.now!)}.`;
  if (x.state === "missing") return `${x.title}${aside}: not in this backup; on the shelves now with ${cw(x.now!)}.`;
  return `${x.title}: in this backup (${cw(x.then!)}) but no longer on the shelves.`;
}

// ── L51: one work's manuscript from a backup, into "Shelve a manuscript" ──

/** The window event that hands a manuscript to the import form (detail: { md }). Nothing is saved by it. */
export const IMPORT_EVENT = "soj:import-manuscript";

/** The text of one manuscript in a checked backup, or null (not in it, or not readable text). */
export function backupManuscript(bytes: Uint8Array, file: string): string | null {
  if (!/^manuscripts\/[^/]+\.md$/.test(file)) return null;
  const z = readStoredZip(bytes);
  if ("error" in z) return null;
  const f = z.files.find((x) => x.name === file);
  if (!f) return null;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(f.data); } catch { return null; }
}

// ── L54: a backup's family wall or timeline, into the atlas editor ──

/** This tab's hand-over from "Check a backup" to the atlas editor (sessionStorage; never the address or the server). */
export const ATLAS_HANDOFF_KEY = "soj:atlas-from-backup";
export type AtlasHandoff = { kind: "lineage" | "timeline"; text: string; exported?: string };

/** The text of a backup's atlas/lineage.json or atlas/timeline.json, laid out as the editor shows JSON; null when
 *  it isn't in the zip or isn't readable text. A file that isn't JSON is given as it is, so the editor says why. */
export function backupAtlasText(bytes: Uint8Array, kind: "lineage" | "timeline"): string | null {
  const z = readStoredZip(bytes);
  if ("error" in z) return null;
  const f = z.files.find((x) => x.name === `atlas/${kind}.json`);
  if (!f) return null;
  let t: string;
  try { t = new TextDecoder("utf-8", { fatal: true }).decode(f.data); } catch { return null; }
  try { return JSON.stringify(JSON.parse(t), null, 2) + "\n"; } catch { return t; }
}

/** Reads (safely) a hand-over left in this tab for one editor; anything else is ignored. */
export function readAtlasHandoff(raw: string | null, kind: "lineage" | "timeline"): AtlasHandoff | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || v.kind !== kind || typeof v.text !== "string" || v.text.length > 400_000) return null;
    return { kind, text: v.text, ...(typeof v.exported === "string" ? { exported: v.exported.slice(0, 40) } : {}) };
  } catch { return null; }
}
