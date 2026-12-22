import "server-only";
import { cache } from "react";
import { isLibraryMode } from "../config";
import type { Member } from "../auth/member";
import { groupWorks } from "./catalog";
import { loadLocalManuscripts } from "./local-source";
import { parseManuscript, summarize } from "./parse";
import type { Manuscript, ManuscriptSummary, Work } from "./types";

/**
 * Manuscript source.
 * - local (default): content/manuscripts samples; loans are enforced in the browser only.
 * - supabase (MANUSCRIPT_SOURCE=supabase): the catalog comes from `manuscripts.summary`
 *   (no text); the text is downloaded with the reader's own session, so Storage RLS only
 *   releases it to the owner or to a reader with an active loan.
 */
export const usesStorage = () => isLibraryMode && process.env.MANUSCRIPT_SOURCE === "supabase";

const textCache = new Map<string, Manuscript>();

const loadSummaries = cache(async (role: Member["role"]): Promise<ManuscriptSummary[]> => {
  if (!usesStorage()) {
    const all = await loadLocalManuscripts();
    return all.filter((m) => role === "owner" || m.meta.visibility === "all").map(summarize);
  }
  const { supabaseServer } = await import("../supabase/server");
  const { data, error } = await (await supabaseServer()).from("manuscripts").select("summary");
  if (error) throw new Error(`Could not list manuscripts: ${error.message}`);
  return (data ?? []).map((r) => r.summary as ManuscriptSummary);
});

export async function getCatalog(member: Pick<Member, "role">): Promise<Work[]> {
  return groupWorks(await loadSummaries(member.role));
}

export async function getWork(member: Pick<Member, "role">, slug: string): Promise<Work | null> {
  return (await getCatalog(member)).find((w) => w.slug === slug) ?? null;
}

/** Full text, or null if it does not exist or this reader may not open it right now. */
export async function getManuscript(member: Pick<Member, "role">, key: string): Promise<Manuscript | null> {
  if (!usesStorage()) {
    const all = await loadLocalManuscripts();
    return all.find((m) => m.key === key && (member.role === "owner" || m.meta.visibility === "all")) ?? null;
  }
  const { supabaseServer } = await import("../supabase/server");
  const sb = await supabaseServer();
  const { data: row } = await sb.from("manuscripts").select("storage_path, updated_at").eq("key", key).maybeSingle();
  if (!row) return null;
  const ck = `${row.storage_path}@${row.updated_at}`;
  const { data: file, error } = await sb.storage.from("manuscripts").download(row.storage_path);
  if (error || !file) return null; // RLS: no active loan
  const cached = textCache.get(ck);
  if (cached) return cached;
  const m = parseManuscript(await file.text());
  textCache.set(ck, m);
  return m;
}
