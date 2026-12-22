export const DEFAULT_WPM = 230;
export const IDLE_THRESHOLD_MS = 120_000;
export const MIN_SESSION_SECONDS = 60;
export const MIN_PLAUSIBLE_WPM = 60;
export const MAX_PLAUSIBLE_WPM = 1200;
const WINDOW = 12;
const DECAY = 0.85;
const PRIOR_WEIGHT_MINUTES = 10;

export interface SessionSample {
  activeSeconds: number;
  wordsRead: number;
  /** ISO timestamp the session ended (or started); used for recency ordering. */
  at: string;
  manuscriptKey?: string;
}

export function sessionWpm(s: SessionSample): number {
  return s.activeSeconds > 0 ? s.wordsRead / (s.activeSeconds / 60) : 0;
}

export function isValidSession(s: SessionSample): boolean {
  if (!(s.activeSeconds >= MIN_SESSION_SECONDS) || !(s.wordsRead > 0)) return false;
  const wpm = sessionWpm(s);
  return wpm >= MIN_PLAUSIBLE_WPM && wpm <= MAX_PLAUSIBLE_WPM;
}

export interface SpeedEstimate {
  wpm: number;
  sessionsUsed: number;
  basis: "default" | "learning" | "personal";
}

/**
 * Rolling weighted average of reading speed.
 * weight_i = activeMinutes_i × 0.85^age (age 0 = most recent), over the last 12 valid sessions,
 * blended with a 230 wpm prior worth 10 minutes so early sessions nudge, not swing, the estimate.
 */
export function estimateWpm(sessions: SessionSample[], prior = DEFAULT_WPM): SpeedEstimate {
  const valid = sessions
    .filter(isValidSession)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, WINDOW);
  if (valid.length === 0) return { wpm: prior, sessionsUsed: 0, basis: "default" };
  let num = prior * PRIOR_WEIGHT_MINUTES;
  let den = PRIOR_WEIGHT_MINUTES;
  let minutes = 0;
  valid.forEach((s, age) => {
    const m = s.activeSeconds / 60;
    const w = m * DECAY ** age;
    num += w * sessionWpm(s);
    den += w;
    minutes += m;
  });
  return {
    wpm: Math.round(num / den),
    sessionsUsed: valid.length,
    basis: valid.length >= 3 && minutes >= 30 ? "personal" : "learning",
  };
}
