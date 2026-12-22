import { describe, it, expect } from "vitest";
import { creditWords, MAX_STEP_WORDS } from "./useSessionTracker";

describe("creditWords", () => {
  it("credits forward contiguous progress only", () => {
    expect(creditWords(null, 500)).toBe(0); // first report is the baseline
    expect(creditWords(100, 400)).toBe(300);
    expect(creditWords(400, 100)).toBe(0); // going back
    expect(creditWords(0, MAX_STEP_WORDS + 1)).toBe(0); // a jump via contents is navigation
  });
});
