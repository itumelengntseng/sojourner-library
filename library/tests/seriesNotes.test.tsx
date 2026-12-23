import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { notesFilename, notesMarkdown, seriesFileKey, seriesNotesLine, SERIES_NO_NOTES, type ExportWork } from "@/lib/ledger";
import { buildPreviewExport } from "@/components/PreviewNotesExport";
import { YourSeries } from "@/components/YourSeries";
import { yourSeries } from "@/lib/yourSeries";

// L17: one notes file for a whole series, in series order.
const work = (title: string, body: string): ExportWork => ({
  title, author: "Itumeleng Ntseng",
  chapters: [{ position: 1, title: "Placeholder chapter", notes: [{ anchorText: "", body, createdAt: 1 }], highlights: [] }],
});
const at = Date.parse("2026-12-23T08:00:00Z");

describe("Notes for this series (L17)", () => {
  it("the file says which series, keeps the works in the order given, and says so when there are none", () => {
    const md = notesMarkdown([work("Second", "Note two."), work("First", "Note one.")], at, "", "Placeholder Series");
    expect(md).toContain(seriesNotesLine("Placeholder Series"));
    expect(md.indexOf("## Second")).toBeLessThan(md.indexOf("## First"));
    expect(md).toContain("Itumeleng Ntseng");
    const empty = notesMarkdown([], at, "", "Placeholder Series");
    expect(empty).toContain(SERIES_NO_NOTES);
    expect(notesMarkdown([], at)).not.toContain("Series:");
  });
  it("names the file after the series", () => {
    expect(seriesFileKey("Local QA  Séries!")).toBe("series-local-qa-series");
    expect(notesFilename(seriesFileKey("Placeholder Series"), at)).toBe("sojourner-notes-series-placeholder-series-2026-12-23.md");
  });
  it("the preview file holds only the series' works, in series order, with the reader's own notes", () => {
    const read = (k: string) => (k === "soj:ann:placeholder-work-two:1" ? JSON.stringify({ notes: [{ anchor: 0, body: "Mine in two.", createdAt: 2 }] })
      : k === "soj:ann:placeholder-work-one:1" ? JSON.stringify({ notes: [{ anchor: 0, body: "Mine in one.", createdAt: 1 }] })
      : k === "soj:ann:placeholder-work-three:1" ? JSON.stringify({ notes: [{ anchor: 0, body: "Not in the series.", createdAt: 3 }] }) : null);
    const md = buildPreviewExport(read, at, undefined, {}, { name: "Placeholder Series", slugs: ["placeholder-work-two", "placeholder-work-one"] });
    expect(md).toContain(seriesNotesLine("Placeholder Series"));
    expect(md).not.toContain("Not in the series.");
    expect(md.indexOf("Mine in two.")).toBeLessThan(md.indexOf("Mine in one."));
    expect(buildPreviewExport(() => null, at, undefined, {}, { name: "Placeholder Series", slugs: ["placeholder-work-one"] })).toContain(SERIES_NO_NOTES);
  });
  it("Your series offers the series file: a link in library mode, a download button in preview", () => {
    const rows = yourSeries([
      { slug: "a", title: "A", series: "Placeholder Series", words: 100, bookmarkOffset: 0, finished: true },
      { slug: "b", title: "B", series: "Placeholder Series", words: 100, bookmarkOffset: 0, finished: false },
    ], 230);
    expect(rows[0].slugs).toEqual(["a", "b"]);
    expect(renderToStaticMarkup(<YourSeries rows={rows} />)).toMatch(/href="\/ledger\/notes\?series=Placeholder%20Series"[^>]*>Notes for this series/);
    const preview = renderToStaticMarkup(<YourSeries rows={rows} notes="preview" />);
    expect(preview).toMatch(/<button type="button"[^>]*>Notes for this series<span class="sr-only">: Placeholder Series<\/span><\/button>/);
  });
});
