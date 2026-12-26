// Reading-room keyboard shortcuts — one table drives both the key handler and the help card.
export type ReaderKeyAction = "prevPage" | "nextPage" | "contents" | "bookmark" | "note" | "larger" | "smaller" | "layout" | "find" | "prevFound" | "nextFound" | "help" | "prevLine" | "nextLine";

export interface Shortcut { keys: string[]; label: string; action: ReaderKeyAction; proof: boolean }

export const SHORTCUTS: readonly Shortcut[] = [
  { keys: ["←", "→"], label: "Turn the page (paged layout)", action: "nextPage", proof: true },
  { keys: ["C"], label: "Open or close the contents", action: "contents", proof: true },
  { keys: ["/"], label: "Find in this work (opens the contents)", action: "find", proof: true },
  { keys: ["[", "]"], label: "Previous or next found place (after a find)", action: "nextFound", proof: true },
  { keys: ["P"], label: "Switch between paged and scroll", action: "layout", proof: true },
  { keys: ["+", "−"], label: "Larger or smaller text", action: "larger", proof: true },
  { keys: ["↑", "↓"], label: "Move the reading ruler a line (with the ruler on)", action: "nextLine", proof: true },
  { keys: ["B"], label: "Bookmark here", action: "bookmark", proof: false },
  { keys: ["N"], label: "Write a margin note", action: "note", proof: false },
  { keys: ["?"], label: "Show these keys", action: "help", proof: true },
  { keys: ["Esc"], label: "Close this card or the contents", action: "help", proof: true },
];

/** Shortcuts that apply here (the proof copy has no bookmark or notes). */
export function shortcutsFor(proof: boolean): Shortcut[] {
  // C66: outside the proof copy, Contents also holds the time left and "Go to your bookmark".
  return SHORTCUTS.filter((s) => !proof || s.proof).map((s) =>
    s.action === "contents" && !proof ? { ...s, label: "Open or close the contents — time left in the book, and Go to your bookmark" } : s);
}

/** Which action a key press means, or null. Ignores presses with Ctrl/Alt/Meta so browser shortcuts still work. */
export function actionForKey(e: { key: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; shiftKey?: boolean }, proof: boolean, ruler = false): ReaderKeyAction | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  // L62: with the reading ruler on, ↑ and ↓ move it a line; otherwise they scroll as usual
  if (ruler && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) return e.key === "ArrowUp" ? "prevLine" : "nextLine";
  const map: Record<string, ReaderKeyAction> = {
    ArrowLeft: "prevPage", ArrowRight: "nextPage", c: "contents", C: "contents", p: "layout", P: "layout",
    "+": "larger", "=": "larger", "-": "smaller", "_": "smaller", "?": "help", "/": "find", "[": "prevFound", "]": "nextFound",
    b: "bookmark", B: "bookmark", n: "note", N: "note",
  };
  const a = map[e.key] ?? null;
  if (proof && (a === "bookmark" || a === "note")) return null;
  return a;
}
