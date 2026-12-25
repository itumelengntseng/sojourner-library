import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kitFormSignature, kitSignature } from "@/lib/leaveGuard";
import { PITCHES } from "@/content/pitches";

const k = PITCHES[0];
const formOf = (over: Record<string, unknown> = {}) => {
  const f: Record<string, unknown> = { logline: k.logline, synopsis: k.synopsis, themes: k.themes.join("\n"), comparables: "", audience: "",
    formats: "", sample: k.sample, authorNote: k.authorNote, contact: "", ...over };
  return (n: string) => f[n];
};

describe("L56: the editors know when there are changes not yet saved", () => {
  it("reads a kit form the way Save does: whitespace and repeats alone aren't a change", () => {
    expect(kitFormSignature(formOf())).toBe(kitSignature(k));
    expect(kitFormSignature(formOf({ logline: `  ${k.logline}\r\n`, themes: `${k.themes[0]}\n\n${k.themes[0]}` }))).toBe(kitSignature(k));
  });
  it("sees a changed word, a new list item and the own-words tick as changes", () => {
    expect(kitFormSignature(formOf({ synopsis: "Something else." }))).not.toBe(kitSignature(k));
    expect(kitFormSignature(formOf({ formats: "novel" }))).not.toBe(kitSignature(k));
    expect(kitFormSignature(formOf({ ownWords: "on" }))).not.toBe(kitSignature(k));
    expect(kitSignature({ ...k, isPlaceholder: false })).toBe(kitFormSignature(formOf({ ownWords: "on" })));
  });
  it("both editors say Unsaved changes and ask before the page is left; nothing is stored", () => {
    const guard = readFileSync("lib/leaveGuard.ts", "utf8");
    expect(guard).toContain('addEventListener("beforeunload"');
    expect(guard).toContain('removeEventListener("beforeunload"');
    expect(guard).not.toMatch(/localStorage|sessionStorage/);
    for (const f of ["components/PitchKitForm.tsx", "components/AtlasEditor.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("useLeaveGuard(dirty)");
      expect(src).toContain("Unsaved changes");
    }
  });
});
