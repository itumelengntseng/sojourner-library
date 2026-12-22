import { describe, it, expect } from "vitest";
import { checkUpload, normaliseEmail } from "./upload";

const good = `---\ntitle: "Book of Witnesses"\nwork: book-of-witnesses\ncategory: witnesses\nstatus: draft\n---\n\n## One\n\nSome words here.\n`;

describe("checkUpload", () => {
  it("accepts a valid manuscript and derives the storage path", () => {
    const r = checkUpload("witnesses.md", good);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.storagePath).toBe("witnesses/book-of-witnesses.md");
      expect(r.summary.wordCount).toBe(3);
    }
    const c = checkUpload("x.md", good.replace("category: witnesses", "category: sojourner\ncanon_version: composite"));
    expect(c.ok && c.storagePath).toBe("sojourner/book-of-witnesses.composite.md");
  });
  it("rejects wrong type, size, missing frontmatter, bad fields and empty text", () => {
    expect(checkUpload("a.docx", good)).toMatchObject({ ok: false, error: /Markdown/ });
    expect(checkUpload("a.md", good, 6 * 1024 * 1024)).toMatchObject({ ok: false, error: /5 MB/ });
    expect(checkUpload("a.md", "## One\n\ntext")).toMatchObject({ ok: false, error: /frontmatter/ });
    expect(checkUpload("a.md", good.replace("category: witnesses", "category: poems"))).toMatchObject({ ok: false, error: /category/ });
    expect(checkUpload("a.md", `---\ntitle: T\nwork: w\ncategory: atlas\n---\n`)).toMatchObject({ ok: false, error: /No text/ });
    expect(checkUpload("a.md", `---\ntitle: [unclosed\n---\n\n## x\n\ny`)).toMatchObject({ ok: false });
  });
});

describe("normaliseEmail", () => {
  it("lowercases and validates", () => {
    expect(normaliseEmail("  Reader@Example.COM ")).toBe("reader@example.com");
    expect(normaliseEmail("nope")).toBeNull();
  });
});
