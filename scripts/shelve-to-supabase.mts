// Optional helper for Itu: upload every Markdown file in a folder to the private Storage bucket
// and register it in the catalogue. Uses the service-role key from .env.local (never commit it).
// Usage: npx tsx --env-file=.env.local scripts/shelve-to-supabase.mts <folder>
// Re-running replaces the text of the same work/canon; it never deletes anything.
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { checkUpload } from "../src/lib/owner/upload.ts";

const dir = process.argv[2];
if (!dir) throw new Error("Usage: npx tsx --env-file=.env.local scripts/shelve-to-supabase.mts <folder>");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
const sb = createClient(url, key, { auth: { persistSession: false } });


for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md"))) {
  const text = fs.readFileSync(path.join(dir, f), "utf8");
  const r = checkUpload(f, text);
  if (!r.ok) { console.error(`✗ ${f}: ${r.error}`); continue; }
  const s = r.summary;
  const up = await sb.storage.from("manuscripts").upload(r.storagePath, new Blob([text], { type: "text/markdown" }), { upsert: true, contentType: "text/markdown" });
  if (up.error) { console.error(`✗ ${f}: ${up.error.message}`); continue; }
  const row = await sb.from("manuscripts").upsert({ key: s.key, work_slug: s.meta.work, canon_version: s.meta.canon_version ?? null, category: s.meta.category, visibility: s.meta.visibility, storage_path: r.storagePath, summary: s, updated_at: new Date().toISOString() }, { onConflict: "key" });
  console.log(row.error ? `✗ ${f}: ${row.error.message}` : `✓ ${f} → ${r.storagePath} (${s.wordCount} words)`);
}
