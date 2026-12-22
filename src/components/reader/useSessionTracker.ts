"use client";
import { useCallback, useEffect, useRef } from "react";
import { ActivityTimer } from "@/lib/reading-time/activity";
import { newId } from "@/lib/store/actions";
import type { LibraryStore } from "@/lib/store/types";

/** Max words credited for a single position change; bigger jumps are navigation, not reading. */
export const MAX_STEP_WORDS = 2500;

/** Credit only forward, contiguous progress as words read. */
export function creditWords(prevAbs: number | null, nextAbs: number): number {
  if (prevAbs === null) return 0;
  const d = nextAbs - prevAbs;
  return d > 0 && d <= MAX_STEP_WORDS ? d : 0;
}

/**
 * Tracks one reading session for the reader's open book: active time (idle > 2 min ignored,
 * hidden tab = idle) and words read. Saved every 30 s and when the page is hidden/closed.
 */
export function useSessionTracker(o: { store: LibraryStore; manuscriptKey: string; workSlug: string; enabled: boolean }) {
  const timer = useRef(new ActivityTimer());
  const state = useRef({ id: newId(), at: new Date().toISOString(), words: 0, lastAbs: null as number | null, seconds: 0 });

  const report = useCallback((abs: number) => {
    state.current.words += creditWords(state.current.lastAbs, abs);
    state.current.lastAbs = abs;
    timer.current.signal(Date.now());
  }, []);

  useEffect(() => {
    if (!o.enabled) return;
    const t = timer.current;
    const s = state.current;
    const flush = () => {
      s.seconds += t.drain();
      if (s.seconds <= 0 && s.words <= 0) return;
      o.store.addSession({ id: s.id, manuscriptKey: o.manuscriptKey, workSlug: o.workSlug, at: s.at, activeSeconds: s.seconds, wordsRead: s.words }).catch(() => {});
    };
    const activity = () => (document.visibilityState === "visible" ? t.signal(Date.now()) : undefined);
    const vis = () => {
      if (document.visibilityState === "hidden") {
        t.pause(Date.now());
        flush();
      } else t.signal(Date.now());
    };
    t.signal(Date.now());
    const evs = ["scroll", "keydown", "pointerdown", "pointermove", "wheel", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pagehide", flush);
    const iv = setInterval(flush, 30_000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, activity));
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("pagehide", flush);
      clearInterval(iv);
      t.pause(Date.now());
      flush();
    };
  }, [o.enabled, o.store, o.manuscriptKey, o.workSlug]);

  return { report };
}
