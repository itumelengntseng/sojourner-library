import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { glossaryFromBody, glossaryText, parseGlossary } from "@/lib/glossary";
import { cardOptions, chainlineEntries, type CardWork } from "@/lib/chainlineCard";
import { zipStored } from "@/lib/zip";
import { addUser, asUser, attempt, freshDb } from "./helpers/db";

// L4: placeholder words and meanings, for these tests only. The real ones are Itu's to write.
const SAMPLE = "placeholder-word = Placeholder meaning for the test only\nAnother placeholder = Second test meaning";

describe("glossary in the Library (L4)", () => {
  it("reads 'word = meaning' lines, and writes them back the same", () => {
    const g = parseGlossary(`${SAMPLE}\n\n`);
    expect(g.ok).toBe(true);
    expect(g.words).toEqual({ "placeholder-word": "Placeholder meaning for the test only", "Another placeholder": "Second test meaning" });
    expect(parseGlossary(glossaryText(g.words)).words).toEqual(g.words);
  });
  it("says what's wrong with a line: no '=', a missing half, a repeat", () => {
    const g = parseGlossary("no equals sign\n= no word\nword =\nrepeat = one\nRepeat = two");
    expect(g.ok).toBe(false);
    expect(g.errors).toEqual([
      'Line 1: write it as "word = meaning".',
      "Line 2: both the word and its meaning are needed.",
      "Line 3: both the word and its meaning are needed.",
      'Line 5: "Repeat" is already on line 4.',
    ]);
  });
  it("starts empty and ignores anything stored that isn't word → meaning", () => {
    expect(parseGlossary("").words).toEqual({});
    expect(glossaryFromBody(null)).toEqual({});
    expect(glossaryFromBody({ words: { a: "b", c: 3, " ": "x" } })).toEqual({ a: "b" });
  });
  it("travels in the Send to Chainline zip only when it has words, and Chainline's import takes it", () => {
    const work: CardWork = { title: "Placeholder Work", slug: "placeholder-work", author: "Itumeleng Ntseng",
      chapters: [{ position: 1, title: "Chapter one", body: "Placeholder paragraph with placeholder-word.", archived: false }] };
    const AT = new Date("2026-12-22T09:00:00Z");
    expect(chainlineEntries(work, cardOptions(new URLSearchParams(), work), AT).map((e) => e.name)).not.toContain("glossary.json");
    const withG = { ...work, glossary: parseGlossary(SAMPLE).words };
    const entries = chainlineEntries(withG, cardOptions(new URLSearchParams(), withG), AT);
    expect(entries.map((e) => e.name)).toContain("glossary.json");
    let py = true;
    try { execFileSync("python3", ["--version"]); } catch { py = false; }
    const importer = resolve(__dirname, "../../chainline/lab/import_books.py");
    if (!py || !existsSync(importer)) return;
    const dir = mkdtempSync(join(tmpdir(), "gloss-"));
    writeFileSync(join(dir, "w.zip"), zipStored(entries, AT));
    execFileSync("python3", ["-I", importer, "edition", join(dir, "w.zip"), join(dir, "books")]);
    expect(JSON.parse(readFileSync(join(dir, "books", "placeholder-work", "glossary.json"), "utf-8")).words).toEqual(withG.glossary);
  });
  it("is owner-only in the database: guests and visitors can't read or write it (0015)", async () => {
    const db = await freshDb();
    const O = "00000000-0000-0000-0000-0000000000f1", G = "00000000-0000-0000-0000-0000000000f2";
    await addUser(db, O, "owner");
    await addUser(db, G, "guest");
    const w = (await db.query<{ id: string }>(`insert into works (slug, title, visibility) values ('placeholder-gloss', 'P', 'members') returning id`)).rows[0].id;
    expect(await attempt(db, O, `insert into glossaries (work_id, body) values ($1, '{"words": {"placeholder-word": "test meaning"}}')`, [w])).toBeNull();
    const seen = await asUser(db, O, (tx) => tx.query(`select body from glossaries`));
    expect(seen.rows.length).toBe(1);
    expect((await asUser(db, G, (tx) => tx.query(`select * from glossaries`))).rows.length).toBe(0);
    expect(await attempt(db, G, `update glossaries set body = '{"words": {}}'`)).toBeNull(); // RLS: touches no row
    expect((await asUser(db, O, (tx) => tx.query<{ body: { words: Record<string, string> } }>(`select body from glossaries`))).rows[0].body.words).toEqual({ "placeholder-word": "test meaning" });
    expect(await attempt(db, G, `insert into glossaries (work_id) values ($1)`, [w])).toMatch(/row-level security/);
    expect(await attempt(db, null, `select * from glossaries`)).toMatch(/permission denied/);
    expect(await attempt(db, O, `delete from glossaries`)).toMatch(/permission denied/);
    expect(await attempt(db, O, `update glossaries set body = '{"words": "nope"}'`)).toMatch(/check constraint/);
  });
});
