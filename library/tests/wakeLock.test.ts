import { describe, expect, it } from "vitest";
import { keepScreenOn, wakeLockSupported, type WakeDocument, type WakeNavigator, type WakeSentinel } from "@/lib/wakeLock";

function fakes(opts: { refuse?: boolean } = {}) {
  const log = { requests: 0, releases: 0 };
  let live: (WakeSentinel & { fire: () => void }) | null = null;
  const nav: WakeNavigator = {
    wakeLock: {
      request: async () => {
        log.requests++;
        if (opts.refuse) throw new Error("NotAllowedError");
        const handlers: (() => void)[] = [];
        let released = false;
        const s = {
          release: async () => { if (released) return; released = true; log.releases++; handlers.forEach((h) => h()); },
          addEventListener: (_: "release", fn: () => void) => { handlers.push(fn); },
          fire: () => { released = true; handlers.forEach((h) => h()); },
        };
        live = s;
        return s;
      },
    },
  };
  const listeners = new Set<() => void>();
  const doc: WakeDocument & { show: (v: string) => void; listeners: Set<() => void> } = {
    visibilityState: "visible",
    addEventListener: (_t, fn) => { listeners.add(fn); },
    removeEventListener: (_t, fn) => { listeners.delete(fn); },
    show(v: string) { this.visibilityState = v; listeners.forEach((f) => f()); },
    listeners,
  };
  return { nav, doc, log, live: () => live };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("L59 keep the screen on", () => {
  it("knows when the browser has no wake lock", () => {
    expect(wakeLockSupported({})).toBe(false);
    expect(wakeLockSupported(null)).toBe(false);
    expect(wakeLockSupported(fakes().nav)).toBe(true);
  });
  it("takes the lock, reports on, and releases it on stop", async () => {
    const f = fakes(); const said: string[] = [];
    const k = keepScreenOn(f.nav, f.doc, (r) => said.push(r));
    await k.ready;
    expect(said).toEqual(["on"]); expect(k.held()).toBe(true); expect(f.log.requests).toBe(1);
    await k.stop();
    expect(f.log.releases).toBe(1); expect(k.held()).toBe(false); expect(f.doc.listeners.size).toBe(0);
  });
  it("takes it again when the tab comes back after the browser let it go", async () => {
    const f = fakes();
    const k = keepScreenOn(f.nav, f.doc);
    await k.ready;
    f.doc.visibilityState = "hidden"; f.live()!.fire();
    expect(k.held()).toBe(false);
    f.doc.show("hidden"); await tick();
    expect(f.log.requests).toBe(1);
    f.doc.show("visible"); await tick();
    expect(f.log.requests).toBe(2); expect(k.held()).toBe(true);
    await k.stop();
  });
  it("doesn't ask while the tab is hidden, and asks once it is shown", async () => {
    const f = fakes(); f.doc.visibilityState = "hidden";
    const k = keepScreenOn(f.nav, f.doc);
    await k.ready;
    expect(f.log.requests).toBe(0);
    f.doc.show("visible"); await tick();
    expect(k.held()).toBe(true);
    await k.stop();
  });
  it("reports refused when the browser says no, and unsupported without a wake lock", async () => {
    const f = fakes({ refuse: true }); const said: string[] = [];
    await keepScreenOn(f.nav, f.doc, (r) => said.push(r)).ready;
    const g = fakes();
    await keepScreenOn({}, g.doc, (r) => said.push(r)).ready;
    expect(said).toEqual(["refused", "unsupported"]);
  });
  it("releases a lock that arrives after stop", async () => {
    const f = fakes();
    const k = keepScreenOn(f.nav, f.doc);
    void k.stop();
    await k.ready; await tick();
    expect(f.log.requests).toBe(1); expect(f.log.releases).toBe(1); expect(k.held()).toBe(false);
  });
});
