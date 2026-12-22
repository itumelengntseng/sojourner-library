import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SendToChainline } from "@/components/SendToChainline";
import { glossaryNote } from "@/lib/glossary";

describe("Send to Chainline says whether the zip brings a glossary (L6)", () => {
  it("counts the words, or says why there are none", () => {
    expect(glossaryNote(3)).toBe("The zip brings this work's glossary: 3 words.");
    expect(glossaryNote(1)).toBe("The zip brings this work's glossary: 1 word.");
    expect(glossaryNote(0)).toBe("No glossary words for this work yet, so the zip brings none.");
    expect(glossaryNote(undefined)).toContain("glossary table is switched on");
  });
  it("shows the line in the form, and never a meaning", () => {
    const html = renderToStaticMarkup(<SendToChainline slug="placeholder-work-one" title="Placeholder Work One" chapters={3} glossaryWords={2} />);
    expect(html).toContain("data-glossary-note");
    expect(html).toContain("glossary: 2 words.");
    const off = renderToStaticMarkup(<SendToChainline slug="placeholder-work-one" title="Placeholder Work One" chapters={3} />);
    expect(off).toContain("glossary table is switched on");
  });
  it("is fed the work's own count in the Writer's Room", async () => {
    const src = (await import("node:fs")).readFileSync("app/writers-room/page.tsx", "utf8");
    expect(src).toContain("glossaryWords={w.glossary ? Object.keys(w.glossary).length : undefined}");
  });
});
