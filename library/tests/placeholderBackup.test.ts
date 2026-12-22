import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { importedMessage, importPlan, OWN_WORDS_LINE, parseManuscript, PLACEHOLDER_AGAIN_LINE, PLACEHOLDER_FILE_LINE, planSummary, saysPlaceholder, type ShelvedWork } from "@/lib/manuscript";
import { manuscriptMarkdown, type ExportWork } from "@/lib/manuscriptExport";

// L2 / C242: a backup of placeholder text says so, and re-importing it keeps the Placeholder mark.
const AT = new Date("2026-12-22T09:00:00Z");
const work = (isPlaceholder?: boolean): ExportWork => ({ title: "Placeholder Work", slug: "placeholder-work", author: "Itumeleng Ntseng", isPlaceholder,
  chapters: [{ position: 1, title: "Chapter one", body: "Placeholder paragraph.", archived: false }] });
const shelved = (placeholder: boolean): ShelvedWork => ({ title: "Placeholder Work", setAside: false, placeholder, chapters: [{ position: 1, title: "Chapter one", words: 2, archived: false }] });

describe("placeholder backups (C242)", () => {
  it("a placeholder work's backup carries placeholder: true in its front matter; the author's own words don't", () => {
    expect(manuscriptMarkdown(work(true), "shelved", AT)).toMatch(/\nchapters: 1\nplaceholder: true\n---\n/);
    expect(manuscriptMarkdown(work(false), "shelved", AT)).not.toContain("placeholder:");
    expect(manuscriptMarkdown(work(), "shelved", AT)).not.toContain("placeholder:");
  });
  it("reads the flag only from front matter, never from the text", () => {
    expect(saysPlaceholder(manuscriptMarkdown(work(true), "shelved", AT))).toBe(true);
    expect(saysPlaceholder("## Chapter\n\nplaceholder: true\n")).toBe(false);
    expect(saysPlaceholder("---\ntitle: \"x\"\nplaceholder: false\n---\n## C\n\nText\n")).toBe(false);
    expect(parseManuscript(manuscriptMarkdown(work(true), "shelved", AT)).placeholderFile).toBe(true);
  });
  it("the import preview says the work stays a placeholder, instead of 'your own words'", () => {
    const parsed = parseManuscript(manuscriptMarkdown(work(true), "shelved", AT));
    const over = planSummary(importPlan(parsed, shelved(true)));
    expect(over).toContain(PLACEHOLDER_FILE_LINE);
    expect(over).not.toContain(OWN_WORDS_LINE);
    expect(planSummary(importPlan(parsed, shelved(false)))).toContain(PLACEHOLDER_AGAIN_LINE);
    expect(planSummary(importPlan(parsed, undefined))).toContain(PLACEHOLDER_FILE_LINE);
    // the author's own file over a placeholder still says Save makes it theirs (C221)
    expect(planSummary(importPlan(parseManuscript("## Chapter one\n\nMy own text.\n"), shelved(true)))).toContain(OWN_WORDS_LINE);
  });
  it("the saved message and the save itself keep the mark", () => {
    expect(importedMessage("W", 1, 2, "draft", "owner", true, true)).toContain("marked Placeholder");
    expect(importedMessage("W", 1, 2, "draft", "owner", true, true)).not.toContain("no longer a placeholder");
    const action = readFileSync("app/writers-room/actions.ts", "utf8");
    expect(action).toMatch(/if \(parsed\.placeholderFile\)[\s\S]*update\(\{ is_placeholder: true \}\)\.eq\("slug", slug\)/);
    const server = readFileSync("lib/backupServer.ts", "utf8");
    expect(server).toContain('select("id, title, author, is_placeholder")');
    expect(server).toContain("isPlaceholder: Boolean(w.is_placeholder)");
  });
});
