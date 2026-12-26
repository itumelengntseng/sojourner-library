import { describe, expect, it } from "vitest";
import { canGoFullScreen, fullScreenLabel } from "@/lib/fullScreen";

describe("L61 full screen", () => {
  it("is offered only where the browser can", () => {
    expect(canGoFullScreen({ fullscreenEnabled: true, documentElement: { requestFullscreen: () => {} } })).toBe(true);
    expect(canGoFullScreen({ fullscreenEnabled: false, documentElement: { requestFullscreen: () => {} } })).toBe(false);
    expect(canGoFullScreen({ fullscreenEnabled: true, documentElement: {} })).toBe(false);
    expect(canGoFullScreen({})).toBe(false);
    expect(canGoFullScreen(null)).toBe(false);
  });
  it("names the way back once full screen", () => {
    expect(fullScreenLabel(false)).toBe("Full screen");
    expect(fullScreenLabel(true)).toBe("Leave full screen");
  });
});
