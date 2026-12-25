"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { saveAtlasAction, type AtlasState } from "@/app/writers-room/atlas/actions";
import { checkAtlas, parseForForm, placeholderLine, toAtlasText, type AtlasKind } from "@/lib/atlas";
import { LineageForm, TimelineForm } from "./AtlasForms";
import { ATLAS_HANDOFF_KEY, readAtlasHandoff } from "@/lib/backupCheck";
import { useLeaveGuard } from "@/lib/leaveGuard";

const initial: AtlasState = { ok: false, message: "" };

/** One person / place / event at a time, or the whole document as JSON; the file checks run as the Keeper edits. */
export function AtlasEditor({ kind, text, works, canSave, placeholdersOnly = false }: { kind: AtlasKind; text: string; works: Record<string, string>; canSave: boolean; placeholdersOnly?: boolean }) {
  const knownWorks = useMemo(() => Object.keys(works), [works]);
  const [mode, setMode] = useState<"form" | "json">("form");
  const [state, action, pending] = useActionState(saveAtlasAction, initial);
  const [body, setBody] = useState(text);
  // L54: a family wall or timeline handed over from "Check a backup" (this tab only); taken once, never saved by itself
  const [fromBackup, setFromBackup] = useState<string | null>(null);
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let h = null;
    try { h = readAtlasHandoff(window.sessionStorage.getItem(ATLAS_HANDOFF_KEY), kind); } catch { /* storage off */ }
    if (!h) return;
    try { window.sessionStorage.removeItem(ATLAS_HANDOFF_KEY); } catch { /* storage off */ }
    setBody(h.text);
    if (!(kind === "lineage" ? parseForForm("lineage", h.text) : parseForForm("timeline", h.text))) setMode("json");
    setFromBackup(h.exported ? h.exported.slice(0, 10) : "");
  }, [kind]);
  useEffect(() => { if (fromBackup !== null) note.current?.focus(); }, [fromBackup]);
  // L56: changes not yet saved are named beside Save, and leaving the page asks first
  const [saved, setSaved] = useState(text);
  useEffect(() => { setSaved(text); }, [text]);
  const lastBody = useRef(body);
  lastBody.current = body;
  useEffect(() => { if (state.ok) setSaved(lastBody.current); }, [state]);
  const dirty = body !== saved;
  useLeaveGuard(dirty);
  const check = useMemo(() => checkAtlas(kind, body, knownWorks), [kind, body, knownWorks]);
  const count = check.ok ? ("people" in check.value ? `${check.value.people.length} people` : `${check.value.places.length} places · ${check.value.events.length} events`) : null;
  const id = `atlas-${kind}`;
  const parsed = useMemo(() => (kind === "lineage" ? parseForForm("lineage", body) : parseForForm("timeline", body)), [kind, body]);
  const tab = (m: "form" | "json", label: string) => (
    <button type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
      className={`rounded px-3 py-1 font-sans text-xs ${mode === m ? "bg-lamplight text-ink" : "text-sandstone hover:text-lamplight"}`}>{label}</button>
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="kind" value={kind} />
      {fromBackup !== null && (
        <p ref={note} tabIndex={-1} role="status" data-atlas-from-backup className="rounded-sm border border-lamplight/50 px-3 py-2 font-sans text-xs text-lamplight">
          {kind === "lineage" ? "This is the family wall" : "This is the timeline"} from your backup{fromBackup ? ` made ${fromBackup}` : ""}. Check it below, then {kind === "lineage" ? "Save the family wall" : "Save the timeline"} to bring it back; “Undo my changes” puts back the copy in use. Nothing is saved until you press Save.
        </p>
      )}
      {/* C222: what's still placeholder in this copy, live as the Keeper edits. */}
      {check.ok && <p className="font-sans text-xs text-sandstone" data-placeholder-line>{placeholderLine(check.value)}</p>}
      <div role="group" aria-label="How to edit" className="flex gap-1">{tab("form", "One at a time")}{tab("json", "Whole file (JSON)")}</div>
      {mode === "form" ? (
        <>
          <input type="hidden" name="body" value={body} />
          {!parsed ? <p className="font-sans text-sm text-ember">The JSON has a problem the form can&apos;t open — fix it under “Whole file (JSON)”, or Undo my changes.</p>
            : "people" in parsed ? <LineageForm value={parsed} works={works} onChange={(v) => setBody(toAtlasText(v))} startOnlyPlaceholders={placeholdersOnly} />
            : <TimelineForm value={parsed} works={works} onChange={(v) => setBody(toAtlasText(v))} startOnlyPlaceholders={placeholdersOnly} />}
        </>
      ) : (
        <>
          <label htmlFor={id} className="font-sans text-xs uppercase tracking-wider text-sandstone">{kind === "lineage" ? "Lineage (JSON)" : "Timeline (JSON)"}</label>
          <textarea id={id} name="body" rows={16} spellCheck={false} value={body} onChange={(e) => setBody(e.target.value)}
            className="w-full rounded border border-sandstone/40 bg-ink/60 px-3 py-2 font-mono text-xs leading-relaxed text-paper" />
        </>
      )}
      <div role="status" aria-live="polite" className={`font-sans text-xs ${check.ok ? "text-lamplight" : "text-ember"}`}>
        {check.ok ? `Checks out — ${count}.` : (
          <ul className="list-disc pl-5">{check.errors.slice(0, 8).map((e) => <li key={e}>{e}</li>)}{check.errors.length > 8 && <li>…and {check.errors.length - 8} more.</li>}</ul>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={!canSave || pending || !check.ok} className="rounded bg-lamplight px-4 py-2 font-sans text-sm font-semibold text-ink hover:bg-ember disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Saving…" : kind === "lineage" ? "Save the family wall" : "Save the timeline"}
        </button>
        <button type="button" onClick={() => setBody(text)} className="font-sans text-sm text-sandstone underline underline-offset-2 hover:text-lamplight">Undo my changes</button>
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
