import fs from "node:fs/promises";
import path from "node:path";
import { parseManuscript } from "./parse";
import type { Manuscript } from "./types";

const DIR = path.join(process.cwd(), "content", "manuscripts");

let cache: { at: number; items: Manuscript[] } | null = null;

/** Reads and parses every Markdown file in content/manuscripts. Cached for 30 s in dev. */
export async function loadLocalManuscripts(): Promise<Manuscript[]> {
  if (cache && (process.env.NODE_ENV === "production" || Date.now() - cache.at < 30_000)) return cache.items;
  const files = (await fs.readdir(DIR)).filter((f) => f.endsWith(".md")).sort();
  const items: Manuscript[] = [];
  for (const f of files) {
    const src = await fs.readFile(path.join(DIR, f), "utf8");
    items.push(parseManuscript(src));
  }
  cache = { at: Date.now(), items };
  return items;
}
