"use client";
import { useEffect, useState } from "react";
import { BACKUP_KEY, backupNote, parseLastBackup } from "@/lib/backupNote";
import { backupExtrasLine, backupHeadline, backupWorkLine, checkBackup, compareWithShelves, shelfDiffHeadline, shelfDiffLine, type BackupReport } from "@/lib/backupCheck";
import type { ShelvedWork } from "@/lib/manuscript";

function read(): string | null {
  try { return window.localStorage.getItem(BACKUP_KEY); } catch { return null; }
}
function write(v: string) {
  try { window.localStorage.setItem(BACKUP_KEY, v); } catch { /* private mode: the note just won't stick */ }
}

/** C31's "Back up everything" button with C35's per-browser "last backed up" line.
 *  L49: "Check a backup" reads a downloaded zip in this browser and says what it holds and whether it would restore.
 *  L50: and compares it with the shelves as they stand (titles and counts only), so the Keeper knows whether to back up again. */
export function BackupEverything({ shelf }: { shelf?: Record<string, ShelvedWork> }) {
  const [last, setLast] = useState<number | null | undefined>(undefined); // undefined = not read yet
  useEffect(() => { setLast(parseLastBackup(read(), Date.now())); }, []);
  const note = last === undefined ? null : backupNote(last, Date.now());
  const [report, setReport] = useState<BackupReport | null>(null);
  const [checking, setChecking] = useState("");
  const check = async (file: File | undefined) => {
    setReport(null);
    if (!file) { setChecking(""); return; }
    if (file.size > 200_000_000) { setChecking("That file is too large to be a Library backup."); return; }
    setChecking("Checking…");
    try { setReport(checkBackup(new Uint8Array(await file.arrayBuffer()))); setChecking(""); }
    catch { setChecking("That file couldn't be read."); }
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
        <label htmlFor="backup-check" className="block text-sandstone">Check a backup: pick a downloaded backup zip to see what it holds, whether it would restore, and what has changed on the shelves since. It is read in this browser only; nothing is uploaded.</label>
        <input id="backup-check" type="file" accept=".zip,application/zip" onChange={(e) => check(e.target.files?.[0])}
          className="mt-1 block w-full text-sandstone file:mr-2 file:rounded-sm file:border file:border-timber file:bg-stone-wall/70 file:px-2 file:py-1 file:text-paper" />
        <div aria-live="polite" className="mt-1 text-sandstone" data-backup-result>
          {checking && <p>{checking}</p>}
          {report && (
            <>
              <p className={report.ok ? "text-paper" : "text-ember"} data-backup-ok={report.ok ? "yes" : "no"}>{backupHeadline(report)}</p>
              {!report.error && (
                <>
                  <ul className="mt-1 list-disc pl-4">{report.works.map((w) => <li key={w.file} className={w.problems.length ? "text-ember" : ""}>{backupWorkLine(w)}</li>)}</ul>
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
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
