import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SendToChainline } from "@/components/SendToChainline";
import { parseSent, sentKey, sentNote } from "@/lib/chainlineSent";

const NOW = Date.parse("2026-12-22T12:30:00Z"); // 14:30 SAST
const card = (o: Record<string, unknown>) => JSON.stringify({ at: NOW - 1000, colour: "#2A5DB0", subtitle: "Placeholder subtitle", blurb: "Placeholder blurb.", free: 2, ...o });

describe("last sent to Chainline (L5)", () => {
  it("keeps one entry per work", () => {
    expect(sentKey("placeholder-work-one")).toBe("soj:chainline-sent:placeholder-work-one");
    expect(sentKey("a")).not.toBe(sentKey("b"));
  });
  it("reads only sane stored sends", () => {
    expect(parseSent(null, NOW, 3)).toBeNull();
    expect(parseSent("", NOW, 3)).toBeNull();
    expect(parseSent("not json", NOW, 3)).toBeNull();
    expect(parseSent("42", NOW, 3)).toBeNull();
    expect(parseSent(card({ at: "soon" }), NOW, 3)).toBeNull();
    expect(parseSent(card({ at: NOW + 86_400_000 }), NOW, 3)).toBeNull();
    expect(parseSent(card({}), NOW, 3)).toEqual({ at: NOW - 1000, colour: "#2a5db0", subtitle: "Placeholder subtitle", blurb: "Placeholder blurb.", free: 2 });
  });
  it("clamps what it gives back to what the form allows", () => {
    const s = parseSent(card({ colour: "blue", subtitle: "x".repeat(500), blurb: 7, free: 9 }), NOW, 3)!;
    expect(s.colour).toBe("#121212");
    expect(s.subtitle).toHaveLength(120);
    expect(s.blurb).toBe("");
    expect(s.free).toBe(3); // the work now has 3 chapters
    expect(parseSent(card({ free: -4 }), NOW, 3)!.free).toBe(1);
  });
  it("says when it was last sent, in SA time, or that it hasn't been", () => {
    expect(sentNote(null)).toBe("Not sent to Chainline from this browser yet.");
    const t = sentNote(parseSent(card({ at: NOW }), NOW, 3));
    expect(t).toContain("22 Dec 2026");
    expect(t).toContain("14:30");
    expect(t).toContain("from this browser");
  });
  it("still renders the same form, with a status line for the note", () => {
    const html = renderToStaticMarkup(<SendToChainline slug="placeholder-work-one" title="Placeholder Work One" description="A placeholder description." chapters={3} />);
    expect(html).toContain('action="/writers-room/chainline/placeholder-work-one"');
    expect(html).toContain('role="status"');
    expect(html).toContain('value="#121212"');
    expect(html).toContain("A placeholder description.");
    expect(html).toContain('max="3"');
    expect(html).toContain("Download for Chainline");
  });
});
