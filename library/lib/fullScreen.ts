// L61: "Full screen" in the reading room hides the browser's address bar and tabs (the Fullscreen API). Not kept
// between visits (a browser asks for a tap each time) and not offered where the browser can't (iPhone Safari).

export type FullScreenDocument = {
  fullscreenEnabled?: boolean;
  fullscreenElement?: unknown;
  documentElement?: { requestFullscreen?: unknown };
};

export function canGoFullScreen(doc: FullScreenDocument | undefined | null): boolean {
  return !!doc?.fullscreenEnabled && typeof doc.documentElement?.requestFullscreen === "function";
}

export function fullScreenLabel(on: boolean): string {
  return on ? "Leave full screen" : "Full screen";
}

export const FULL_SCREEN_REFUSED = "This browser won't go full screen just now.";
