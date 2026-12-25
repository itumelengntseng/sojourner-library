"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveKitAction, type KitState } from "@/app/pitch-room/actions";
import { KIT_LIMITS, loglineWarning, type PitchKit } from "@/lib/pitch";
import { KIT_HANDOFF_KEY, kitChecks, readKitHandoff } from "@/lib/backupCheck";
import { kitFormSignature, kitSignature, useLeaveGuard } from "@/lib/leaveGuard";

const initial: KitState = { ok: false, message: "" };
const field = "w-full rounded border border-sandstone/40 bg-ink/60 px-3 py-2 font-sans text-sm text-paper";
const label = "flex flex-col gap-1 font-sans text-xs uppercase tracking-wider text-sandstone";
const hint = "font-sans text-[0.7rem] normal-case tracking-normal text-sandstone/90";

/** The Keeper's editor for one pitch kit. Every field is the author's to fill; nothing is suggested. */
export function PitchKitForm({ kit: inUse, canSave }: { kit: PitchKit; canSave: boolean }) {
  const [state, action, pending] = useActionState(saveKitAction, initial);
  // L55: a kit handed over from "Check a backup" (this tab only); taken once, never saved by itself
  const [kit, setKit] = useState(inUse);
  const [fromBackup, setFromBackup] = useState<{ made: string; errors: string[]; missing: string[] } | null>(null);
  const [round, setRound] = useState(0); // remounts the fields when the kit shown changes
  const [logline, setLogline] = useState(inUse.logline);
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let h = null;
    try { h = readKitHandoff(window.sessionStorage.getItem(KIT_HANDOFF_KEY), inUse.slug); } catch { /* storage off */ }
    if (!h) return;
    try { window.sessionStorage.removeItem(KIT_HANDOFF_KEY); } catch { /* storage off */ }
    setKit(h.kit); setLogline(h.kit.logline); setRound((n) => n + 1);
    setFromBackup({ made: h.exported ? h.exported.slice(0, 10) : "", ...kitChecks(h.kit) });
  }, [inUse.slug]);
  useEffect(() => { if (fromBackup) note.current?.focus(); }, [fromBackup]);
  const putBack = () => { setKit(inUse); setLogline(inUse.logline); setRound((n) => n + 1); setFromBackup(null); };
  // L56: changes not yet saved are named beside Save, and leaving the page asks first
  const form = useRef<HTMLFormElement>(null);
  const [saved, setSaved] = useState(() => kitSignature(inUse));
  const [current, setCurrent] = useState(saved);
  const readForm = () => { const f = form.current; if (!f) return null; const d = new FormData(f); return kitFormSignature((n) => d.get(n)); };
  useEffect(() => { const sig = readForm(); if (sig) setCurrent(sig); }, [round]);
  useEffect(() => { if (state.ok) { const sig = readForm(); if (sig) { setSaved(sig); setCurrent(sig); } } }, [state]);
  const dirty = current !== saved;
  useLeaveGuard(dirty);
  const warn = loglineWarning(logline);
  return (
    <form key={round} ref={form} action={action} onChange={() => { const sig = readForm(); if (sig) setCurrent(sig); }} className="flex flex-col gap-5">
      <input type="hidden" name="slug" value={kit.slug} />
      {fromBackup && (
        <div ref={note} tabIndex={-1} role="status" data-kit-from-backup className="rounded-sm border border-lamplight/50 px-3 py-2 font-sans text-xs text-lamplight">
          <p>This is the pitch kit from your backup{fromBackup.made ? ` made ${fromBackup.made}` : ""}. Check it below, then Save the kit to bring it back; <button type="button" onClick={putBack} className="underline underline-offset-2 hover:text-paper">Put back the kit in use</button> undoes it. Nothing is saved until you press Save the kit.</p>
          {fromBackup.errors.length > 0
            ? <><p className="mt-1 text-ember" data-kit-backup-checks="no">Before it can be saved:</p><ul className="list-disc pl-5 text-ember">{fromBackup.errors.map((e) => <li key={e}>{e}</li>)}</ul></>
            : <p className="mt-1" data-kit-backup-checks="ok">It passes the kit&apos;s checks{fromBackup.missing.length ? `; still to fill in: ${fromBackup.missing.join(", ")}` : ""}.</p>}
        </div>
      )}
      {/* C228: while the kit is still a placeholder, say so at the top and point to the tick at the foot. */}
      {kit.isPlaceholder && <p data-kit-placeholder className="rounded-sm border border-ember/50 px-3 py-2 font-sans text-sm text-ember">This kit is still a placeholder — tick <a href="#own-words" className="underline underline-offset-2">“This kit is in my own words”</a> at the foot when it is.</p>}
      <label className={label}>Logline
        <textarea name="logline" rows={2} maxLength={KIT_LIMITS.logline} value={logline} onChange={(e) => setLogline(e.target.value)} className={field} />
        <span className={warn ? `${hint} text-ember` : hint}>{warn ?? "One sentence. Under 50 words lands best."}</span>
      </label>
      <label className={label}>Synopsis
        <textarea name="synopsis" rows={7} maxLength={KIT_LIMITS.synopsis} defaultValue={kit.synopsis} className={field} />
      </label>
      <div className="grid gap-5 sm:grid-cols-3">
        <label className={label}>Themes
          <textarea name="themes" rows={4} defaultValue={kit.themes.join("\n")} className={field} />
          <span className={hint}>One per line.</span>
        </label>
        <label className={label}>Comparable titles
          <textarea name="comparables" rows={4} defaultValue={kit.comparables.join("\n")} className={field} />
          <span className={hint}>One per line.</span>
        </label>
        <label className={label}>Formats
          <textarea name="formats" rows={4} defaultValue={kit.formats.join("\n")} className={field} />
          <span className={hint}>e.g. novel, series, film — one per line.</span>
        </label>
      </div>
      <label className={label}>Audience
        <textarea name="audience" rows={2} maxLength={KIT_LIMITS.audience} defaultValue={kit.audience} className={field} />
      </label>
      <label className={label}>Sample excerpt
        <textarea name="sample" rows={8} maxLength={KIT_LIMITS.sample} defaultValue={kit.sample} className={field} />
        <span className={hint}>The passage you choose to open the door. It is never pulled from the manuscript for you.</span>
      </label>
      <label className={label}>From the author
        <textarea name="authorNote" rows={4} maxLength={KIT_LIMITS.authorNote} defaultValue={kit.authorNote} className={field} />
      </label>
      <label className={label}>Contact
        <input name="contact" maxLength={KIT_LIMITS.contact} defaultValue={kit.contact} className={field} />
        <span className={hint}>Shown on share links only if filled in.</span>
      </label>
      <label className="flex items-start gap-2 font-sans text-sm text-paper">
        <input id="own-words" type="checkbox" name="ownWords" defaultChecked={!kit.isPlaceholder} className="mt-1 accent-lamplight" />
        <span>This kit is in my own words — take off the placeholder mark.</span>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={!canSave || pending} className="rounded bg-lamplight px-4 py-2 font-sans text-sm font-semibold text-ink hover:bg-ember disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Saving…" : "Save the kit"}
        </button>
        {dirty && !pending && <span data-unsaved className="font-sans text-xs text-ember">Unsaved changes{canSave ? "" : " (this preview can't save them)"}</span>}
        {state.message && (
          <div role="status" className={`font-sans text-sm ${state.ok ? "text-lamplight" : "text-ember"}`}>
            {state.message}
            {state.errors && <ul className="mt-1 list-disc pl-5">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          </div>
        )}
      </div>
    </form>
  );
}
