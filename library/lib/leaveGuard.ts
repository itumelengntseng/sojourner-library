// L56: the pitch kit and atlas editors keep work from being lost: while there are changes not yet saved, the
// editor says "Unsaved changes" beside Save, and leaving the page (closing the tab, reloading, following a
// link out) asks the browser's own "Leave site?" first. Nothing is stored; the signatures here are pure.
"use client";

import { useEffect } from "react";
import { parseList, type PitchKit } from "./pitch";

const tidy = (v: unknown) => String(v ?? "").replace(/\r\n?/g, "\n").trim();

/** A kit form's contents as Save would read them (trimmed text, lists one per line), so whitespace alone isn't a change. */
export function kitFormSignature(get: (name: string) => unknown): string {
  return JSON.stringify([
    tidy(get("logline")), tidy(get("synopsis")), parseList(get("themes")), parseList(get("comparables")), tidy(get("audience")),
    parseList(get("formats")), tidy(get("sample")), tidy(get("authorNote")), tidy(get("contact")), get("ownWords") === "on",
  ]);
}

/** The signature of a kit as the editor first shows it. */
export function kitSignature(k: PitchKit): string {
  const form: Record<string, unknown> = {
    logline: k.logline, synopsis: k.synopsis, themes: k.themes.join("\n"), comparables: k.comparables.join("\n"), audience: k.audience,
    formats: k.formats.join("\n"), sample: k.sample, authorNote: k.authorNote, contact: k.contact, ownWords: k.isPlaceholder ? null : "on",
  };
  return kitFormSignature((n) => form[n]);
}

/** While `dirty`, leaving the page asks first (the browser words the question; the page can't). */
export function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
}
