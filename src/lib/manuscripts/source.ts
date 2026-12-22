import "server-only";
import { cache } from "react";
import { isLibraryMode } from "../config";
import type { Member } from "../auth/member";
import { groupWorks } from "./catalog";
import { loadLocalManuscripts } from "./local-source";
import { parseManuscript, summarize } from "./parse";
import type { Manuscript, Work } from "./types";

const useStorage = () => isLibraryMode && process.env.MANUSCRIPT_SOURCE === "supabase";
const parsedCache = new Map<string, Manuscript>();

/** All manuscripts the member may see. In storage mode RLS on `manuscripts` + Storage decides. */
const loadVisible = cache(async (role: Member["role"]): Promise<Manuscript[]> => {
  if (!useStorage()) {
    const all = await loadLocalManuscripts();
    return all.filter((m) => role === "owner" || m.meta.visibility === "all");
  }
  const { supabaseServer } = await import("../supabase/server");
  const sb = await supabaseServer();
  const { data: rows, error } = await sb.from("manuscripts").select("storage_path, updated_at");
  if (error) throw new Error(`Could not list manuscripts: ${error.message}`);
  const out: Manuscript[] = [];
  for (const r of rows ?? []) {
    const ck = `${r.storage_path}@${r.updated_at}`;
    let m = parsedCache.get(ck);
    if (!m) {
      const { data: file, error: e } = await sb.storage.from("manuscripts").download(r.storage_path);
      if (e || !file) continue; // not visible to this reader, or missing
      m = parseManuscript(await file.text());
      parsedCache.set(ck, m);
    }
    out.push(m);
  }
  return out;
});

export async function getCatalog(member: Pick<Member, "role">): Promise<Work[]> {
  return groupWorks((await loadVisible(member.role)).map(summarize));
}

export async function getWork(member: Pick<Member, "role">, slug: string): Promise<Work | null> {
  return (await getCatalog(member)).find((w) => w.slug === slug) ?? null;
}

export async function getManuscript(member: Pick<Member, "role">, key: string): Promise<Manuscript | null> {
  return (await loadVisible(member.role)).find((m) => m.key === key) ?? null;
}
