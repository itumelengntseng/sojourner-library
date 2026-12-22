import { IDLE_THRESHOLD_MS } from "./speed";

/**
 * Idle-aware active-time accumulator. Call `signal(now)` on any reader activity
 * (scroll, key, pointer, page turn). A gap between consecutive signals counts as reading
 * only if it is ≤ the idle threshold (2 min); longer gaps are treated as idle and ignored.
 * `pause(now)` (tab hidden, reader closed) banks the last gap and stops the clock.
 */
export class ActivityTimer {
  private last: number | null = null;
  private activeMs = 0;
  constructor(private readonly idleMs = IDLE_THRESHOLD_MS) {}

  signal(now: number): void {
    if (this.last !== null) {
      const gap = now - this.last;
      if (gap > 0 && gap <= this.idleMs) this.activeMs += gap;
    }
    this.last = now;
  }

  pause(now: number): void {
    if (this.last !== null) this.signal(now);
    this.last = null;
  }

  get running(): boolean {
    return this.last !== null;
  }

  /** Active seconds so far (whole seconds). */
  activeSeconds(): number {
    return Math.floor(this.activeMs / 1000);
  }

  /** Take the accumulated time and reset the counter (clock keeps running). */
  drain(): number {
    const s = this.activeSeconds();
    this.activeMs -= s * 1000;
    return s;
  }
}
