// L49: check a "Back up everything" zip (C31) in the browser before trusting it: does it read back whole,
// how many works, chapters and words it holds, and would each manuscript shelve again. Titles and counts
// only, never chapter text. Pure, so it is unit-tested; nothing is uploaded or saved.
import { parseManuscript } from "./manuscript";
import { crc32 } from "./zip";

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

export interface BackupWork { file: string; title: string; chapters: number; words: number; placeholder: boolean; problems: string[] }
export interface BackupReport {
  ok: boolean;
  error?: string;
  exported?: string;
  works: BackupWork[];
  setAside: { file: string; chapters: number }[];
  /** library/*.json and atlas/*.json: present and readable, missing, or unreadable. */
  extras: { name: string; state: "ok" | "missing" | "unreadable"; count?: number }[];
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
      placeholder: !!parsed?.placeholderFile, problems });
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
  return { ok, ...(exported ? { exported } : {}), works, setAside, extras };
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
