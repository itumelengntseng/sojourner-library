import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { SendToChainline } from "@/components/SendToChainline";
import { cardInk } from "@/lib/chainlineCard";

describe("Send to Chainline previews the card (L7)", () => {
  it("picks the title ink Chainline's shelf picks", () => {
    expect(cardInk("#121212")).toBe("#fff");
    expect(cardInk("#ffffff")).toBe("#111");
    expect(cardInk("#f2d35b")).toBe("#111");
    expect(cardInk("#2a5db0")).toBe("#fff");
    expect(cardInk("blue")).toBe("#fff"); // not a colour: the shelf's default dark field
  });
  it("matches the room's own inkOn() for every colour tried", () => {
    // Chainline's rule, read from its own page script, so the two houses can't drift apart
    const src = readFileSync("../chainline/lab/static/room.js", "utf8");
    const lum = src.slice(src.indexOf("const lum ="), src.indexOf("const inkOn ="));
    const ink = src.slice(src.indexOf("const inkOn ="), src.indexOf("const colourOf ="));
    const inkOn = new Function(`${lum}\n${ink}\nreturn inkOn;`)() as (h: string) => string;
    for (let i = 0; i < 400; i++) {
      const hex = "#" + ((i * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, "0");
      expect(cardInk(hex)).toBe(inkOn(hex));
    }
  });
  it("shows the field with the title, the author and the free chapters", () => {
    const html = renderToStaticMarkup(<SendToChainline slug="placeholder-work-one" title="Placeholder Work One" chapters={3} />);
    expect(html).toContain("data-card-preview");
    expect(html).toContain("background:#121212");
    expect(html).toContain("color:#fff");
    expect(html).toContain("Itumeleng Ntseng");
    expect(html).toContain("chapter one free");
    expect(html.match(/Placeholder Work One/g)!.length).toBeGreaterThanOrEqual(2);
  });
});
