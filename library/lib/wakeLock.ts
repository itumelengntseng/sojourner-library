// L59: "Keep the screen on" in the reading room: the browser's Screen Wake Lock, so a long chapter on a phone
// doesn't go dark. The choice is one of the reader settings kept in this browser; nothing goes to the server.
// The browser lets go of the lock when the tab is hidden; the keeper takes it again when the tab is shown.

export type WakeSentinel = { release: () => Promise<void>; addEventListener?: (type: "release", fn: () => void) => void };
export type WakeNavigator = { wakeLock?: { request: (type: "screen") => Promise<WakeSentinel> } };
export type WakeDocument = {
  visibilityState: string;
  addEventListener: (type: "visibilitychange", fn: () => void) => void;
  removeEventListener: (type: "visibilitychange", fn: () => void) => void;
};

export function wakeLockSupported(nav: WakeNavigator | undefined | null): boolean {
  return !!nav?.wakeLock && typeof nav.wakeLock.request === "function";
}

export const WAKE_MESSAGES = {
  on: "The screen stays on while this chapter is open.",
  off: "The screen dims as usual.",
  unsupported: "This browser can't keep the screen on.",
  refused: "This browser won't keep the screen on just now.",
} as const;

/**
 * Hold the screen awake while the page is visible. Resolves "on" once the lock is held, "refused" if the browser
 * said no (low battery, a setting), or "unsupported". The returned stop() releases the lock and stops listening.
 */
export function keepScreenOn(nav: WakeNavigator, doc: WakeDocument, onResult?: (r: "on" | "refused" | "unsupported") => void) {
  let sentinel: WakeSentinel | null = null;
  let stopped = false;
  let asking = false;
  const take = async (report: boolean) => {
    if (stopped || sentinel || asking || doc.visibilityState !== "visible") return;
    if (!wakeLockSupported(nav)) { if (report) onResult?.("unsupported"); return; }
    asking = true;
    try {
      const s = await nav.wakeLock!.request("screen");
      asking = false;
      if (stopped) { await s.release().catch(() => {}); return; }
      sentinel = s;
      s.addEventListener?.("release", () => { if (sentinel === s) sentinel = null; });
      if (report) onResult?.("on");
    } catch {
      asking = false;
      if (report) onResult?.("refused");
    }
  };
  const onVisible = () => { if (doc.visibilityState === "visible") void take(false); };
  doc.addEventListener("visibilitychange", onVisible);
  const ready = take(true);
  return {
    ready,
    held: () => sentinel !== null,
    stop: async () => {
      stopped = true;
      doc.removeEventListener("visibilitychange", onVisible);
      const s = sentinel; sentinel = null;
      if (s) await s.release().catch(() => {});
    },
  };
}
