"use client";
import { useEffect, useRef, useState } from "react";
import { BACKUP_KEY, backupNote, parseLastBackup } from "@/lib/backupNote";
import { ATLAS_HANDOFF_KEY, backupAtlasText, backupKit, KIT_HANDOFF_KEY, backupExtrasLine, backupHeadline, backupManuscript, backupWorkLine, checkBackup, compareWithShelves, IMPORT_EVENT, shelfDiffHeadline, shelfDiffLine, type BackupReport } from "@/lib/backupCheck";
import type { ShelvedWork } from "@/lib/manuscript";
import { atlasDiffHeadline, atlasDiffLine, compareAtlas, type AtlasDigest } from "@/lib/atlasCompare";
import { compareParts, kitsToRestore, partsHeadline, partsLine, type PartsDigest } from "@/lib/backupParts";

function read(): string | null {
  try { return window.localStorage.getItem(BACKUP_KEY); } catch { return null; }
}
function write(v: string) {
  try { window.localStorage.setItem(BACKUP_KEY, v); } catch { /* private mode: the note just won't stick */ }
}

/** C31's "Back up everything" button with C35's per-browser "last backed up" line.
 *  L49: "Check a backup" reads a downloaded zip in this browser and says what it holds and whether it would restore.
 *  L50: and compares it with the shelves as they stand (titles and counts only), so the Keeper knows whether to back up again.
 *  L51: any work in it can be put into "Shelve a manuscript", where the usual preview shows what saving would change.
 *  L52: and its family wall and timeline are compared with the copies in use (names and counts only).
 *  L53: and its halls and pitch kits likewise (names and counts only, never a kit's words). */
export function BackupEverything({ shelf, atlas, parts }: { shelf?: Record<string, ShelvedWork>; atlas?: AtlasDigest; parts?: PartsDigest }) {
  const [last, setLast] = useState<number | null | undefined>(undefined); // undefined = not read yet
  useEffect(() => { setLast(parseLastBackup(read(), Date.now())); }, []);
  const note = last === undefined ? null : backupNote(last, Date.now());
  const [report, setReport] = useState<BackupReport | null>(null);
  const [checking, setChecking] = useState("");
  const [handed, setHanded] = useState("");
  const bytes = useRef<Uint8Array | null>(null);
  const check = async (file: File | undefined) => {
    setReport(null); setHanded(""); bytes.current = null;
    if (!file) { setChecking(""); return; }
    if (file.size > 200_000_000) { setChecking("That file is too large to be a Library backup."); return; }
    setChecking("Checking…");
    try { const b = new Uint8Array(await file.arrayBuffer()); bytes.current = b; setReport(checkBackup(b)); setChecking(""); }
    catch { setChecking("That file couldn't be read."); }
  };
  const handOver = (file: string, title: string) => {
    const md = bytes.current && backupManuscript(bytes.current, file);
    if (!md) { setHanded(`${title} couldn't be read from this backup.`); return; }
    window.dispatchEvent(new CustomEvent(IMPORT_EVENT, { detail: { md } }));
    setHanded(`${title} from this backup is in “Shelve a manuscript” below. Check the preview there; nothing is saved until you press Save to the library.`);
  };
  // L54: hand the backup's family wall or timeline to the atlas editor (this tab only), where its checks run; nothing is saved
  const toEditor = (kind: "lineage" | "timeline") => {
    const text = bytes.current && backupAtlasText(bytes.current, kind);
    const label = kind === "lineage" ? "The family wall" : "The timeline";
    if (!text) { setHanded(`${label} couldn't be read from this backup.`); return; }
    try { window.sessionStorage.setItem(ATLAS_HANDOFF_KEY, JSON.stringify({ kind, text, ...(report?.exported ? { exported: report.exported } : {}) })); }
    catch { setHanded("This browser won't keep it for the editor (private mode?)."); return; }
    window.location.assign(`/writers-room/atlas#${kind === "lineage" ? "lineage-doc" : "timeline-doc"}`);
  };
  // L55: hand one work's pitch kit from the backup to that work's kit editor (this tab only); nothing is saved
  const toKitEditor = (slug: string, title: string) => {
    const kit = bytes.current && backupKit(bytes.current, slug);
    if (!kit) { setHanded(`The pitch kit for ${title} couldn't be read from this backup.`); return; }
    try { window.sessionStorage.setItem(KIT_HANDOFF_KEY, JSON.stringify({ slug, kit, ...(report?.exported ? { exported: report.exported } : {}) })); }
    catch { setHanded("This browser won't keep it for the editor (private mode?)."); return; }
    window.location.assign(`/pitch-room/${slug}/edit`);
  };
  return (
    <div className="mt-4 font-sans text-sm">
      <a href="/writers-room/backup" download
        onClick={() => { const t = Date.now(); write(String(t)); setLast(t); }}
        className="inline-block rounded border border-lamplight/60 px-3 py-1.5 text-lamplight hover:bg-lamplight/10">Back up everything (.zip)</a>
      <span className="ml-2 text-xs text-sandstone">Every manuscript as Markdown, set-aside chapters included, with the halls, pitch kits and the family wall &amp; timeline. Nothing is removed.</span>
      <p role="status" className="mt-1 min-h-4 text-xs text-sandstone">
        {note && <>{note.text}{note.remind && <> <span className="text-ember">{note.remind}</span></>}</>}
      </p>
      <div className="mt-2 text-xs" data-backup-check>
        <label htmlFor="backup-check" className="block text-sandstone">Check a backup: pick a downloaded backup zip to see what it holds, whether it would restore, and what has changed since on the shelves, in the halls and pitch kits, and in the family wall and timeline. It is read in this browser only; nothing is uploaded.</label>
        <input id="backup-check" type="file" accept=".zip,application/zip" onChange={(e) => check(e.target.files?.[0])}
          className="mt-1 block w-full text-sandstone file:mr-2 file:rounded-sm file:border file:border-timber file:bg-stone-wall/70 file:px-2 file:py-1 file:text-paper" />
        <div aria-live="polite" className="mt-1 text-sandstone" data-backup-result>
          {checking && <p>{checking}</p>}
          {report && (
            <>
              <p className={report.ok ? "text-paper" : "text-ember"} data-backup-ok={report.ok ? "yes" : "no"}>{backupHeadline(report)}</p>
              {!report.error && (
                <>
                  <ul className="mt-1 list-disc pl-4">{report.works.map((w) => <li key={w.file} className={w.problems.length ? "text-ember" : ""}>{backupWorkLine(w)}{" "}
                    {w.chapters > 0 && <button type="button" onClick={() => handOver(w.file, w.title)} data-backup-restore={w.file}
                      className="text-lamplight underline underline-offset-2 hover:text-paper">Put in Shelve a manuscript<span className="sr-only">: {w.title}</span></button>}</li>)}</ul>
                  {handed && <p role="status" className="mt-1 text-lamplight" data-backup-handed>{handed}</p>}
                  <p className="mt-1">{backupExtrasLine(report)}</p>
                  {shelf && (() => {
                    const d = compareWithShelves(report, shelf);
                    return (
                      <div className="mt-2" data-backup-shelves={d.upToDate ? "same" : "changed"}>
                        <p className={d.upToDate ? "text-paper" : "text-ember"}>{shelfDiffHeadline(d)}</p>
                        {d.rows.some((x) => x.state !== "same") && (
                          <ul className="mt-1 list-disc pl-4">{d.rows.filter((x) => x.state !== "same").map((x) => <li key={x.slug + x.state}>{shelfDiffLine(x)}</li>)}</ul>
                        )}
                      </div>
                    );
                  })()}
                  {parts && report.parts && (() => {
                    const d = compareParts(report.parts, parts);
                    const lines = d.rows.map(partsLine).filter((x): x is string => !!x);
                    return (
                      <div className="mt-2" data-backup-parts={d.same ? "same" : "changed"}>
                        <p className={d.same ? "text-paper" : "text-ember"}>{partsHeadline(d)}</p>
                        {lines.length > 0 && <ul className="mt-1 list-disc pl-4">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
                        {(() => {
                          const ks = kitsToRestore(report.parts, parts);
                          if (!ks.length) return null;
                          return (
                            <div className="mt-1" data-backup-kits>
                              <p>To bring a pitch kit back, open it in its work&apos;s kit editor, where the usual checks run; nothing is saved until you press Save the kit there:</p>
                              <ul className="mt-1 list-disc pl-4">{ks.map((k) => (
                                <li key={k.slug}>{k.title} ({k.state === "changed" ? "changed since" : "not in use now"}):{" "}
                                  {!shelf || k.slug in shelf
                                    ? <button type="button" data-backup-kit-edit={k.slug} onClick={() => toKitEditor(k.slug, k.title)} className="text-lamplight underline underline-offset-2 hover:text-paper">Put in the kit editor<span className="sr-only">: {k.title}</span></button>
                                    : <span>its work isn&apos;t on the shelves, so shelve it first (above).</span>}
                                </li>))}</ul>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}
                  {atlas && report.atlas && (() => {
                    const d = compareAtlas(report.atlas, atlas);
                    const lines = d.rows.map(atlasDiffLine).filter((x): x is string => !!x);
                    const has = (name: string) => report.extras.some((x) => x.name === name && x.state !== "missing");
                    return (
                      <div className="mt-2" data-backup-atlas={d.same ? "same" : "changed"}>
                        <p className={d.same ? "text-paper" : "text-ember"}>{atlasDiffHeadline(d)}</p>
                        {lines.length > 0 && <ul className="mt-1 list-disc pl-4">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
                        {(has("atlas/lineage.json") || has("atlas/timeline.json")) && (
                          <p className="mt-1">To bring one back, open it in its editor, where the usual checks run; nothing is saved until you press Save there:{" "}
                            {has("atlas/lineage.json") && <button type="button" data-backup-atlas-edit="lineage" onClick={() => toEditor("lineage")} className="text-lamplight underline underline-offset-2 hover:text-paper">Put in the family wall editor</button>}
                            {has("atlas/lineage.json") && has("atlas/timeline.json") && " · "}
                            {has("atlas/timeline.json") && <button type="button" data-backup-atlas-edit="timeline" onClick={() => toEditor("timeline")} className="text-lamplight underline underline-offset-2 hover:text-paper">Put in the timeline editor</button>}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
