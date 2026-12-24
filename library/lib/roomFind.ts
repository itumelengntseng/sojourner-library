import "server-only";
// L28: the Writer's Room finds a word or phrase across every work on the shelves (drafts included), with the
// sentence around each place, so the Keeper can see how a word is used from one work to the next. Owner-only,
// read-only, nothing kept. Preview mode looks in the placeholder catalogue.
import { getWorks } from "./catalogue";
import { findQuery, findSentences, type RoomFindResult } from "./engine/find";
import { ownerClient } from "./writersRoom";

export type RoomFindReply = { ok: true; result: RoomFindResult } | { ok: false; error: string };

export async function findAcrossWorks(query: unknown, work?: unknown, chapter?: unknown, shared?: unknown): Promise<RoomFindReply> {
  const want = findQuery(query);
  const { supabase, reason } = await ownerClient();
  if (reason !== "preview" && !supabase) return { ok: false, error: "This is kept for the Keeper of the Library." };
  if (!want) return { ok: false, error: "Write a word or a short phrase, 2 to 60 characters." };
  // L31: one work only, by slug ("" or none: every work)
  const one = typeof work === "string" && work ? work : null;
  if (work !== undefined && work !== null && typeof work !== "string") return { ok: false, error: "No such work." };
  // L36: one chapter of that work only, by position ("" or none: every chapter)
  const ch = chapter === undefined || chapter === null || chapter === "" ? null : typeof chapter === "number" || typeof chapter === "string" ? Number(chapter) : NaN;
  if (ch !== null && (!one || !Number.isInteger(ch) || ch < 0)) return { ok: false, error: "No such chapter." };
  // L46: only the works shared with readers (every work searched, never one chosen: a chosen work is looked in as it is)
  const sharedOnly = shared === true && !one;
  type Ws = { slug: string; title: string; chapters: { position: number; title: string; body: string }[] }[];
  const narrow = (ws: Ws): Ws | null => {
    if (ch === null) return ws;
    const kept = ws.map((w) => ({ ...w, chapters: w.chapters.filter((c) => c.position === ch) }));
    return kept.some((w) => w.chapters.length) ? kept : null;
  };
  const chapterTitle = (ws: Ws) => (ch === null ? undefined : ws[0]?.chapters[0]?.title);
  const run = (ws: Ws, title?: string): RoomFindReply => {
    const n = narrow(ws);
    if (!n) return { ok: false, error: "No such chapter." };
    const r = findSentences(n, want);
    return { ok: true, result: one ? { ...r, work: title, ...(ch === null ? {} : { chapter: chapterTitle(n) }) } : sharedOnly ? { ...r, shared: true } : r };
  };
  if (!supabase) {
    // the preview catalogue is all placeholders kept for the Keeper: none is shared
    const list = sharedOnly ? [] : getWorks().filter((w) => !one || w.slug === one);
    if (one && !list.length) return { ok: false, error: "No such work." };
    return run(list.map((w) => ({ slug: w.slug, title: w.title, chapters: w.chapters })), list[0]?.title);
  }
  let pick = supabase.from("works").select("id, slug, title").is("archived_at", null);
  if (one) pick = pick.eq("slug", one);
  if (sharedOnly) pick = pick.eq("visibility", "members");
  const { data: works } = await pick.order("title");
  const ws = (works ?? []) as { id: string; slug: string; title: string }[];
  if (one && !ws.length) return { ok: false, error: "No such work." };
  if (!ws.length) return { ok: true, result: { lines: [], found: 0, works: 0, ...(sharedOnly ? { shared: true } : {}) } };
  let pickCh = supabase.from("chapters").select("id, work_id, position, title").in("work_id", ws.map((w) => w.id)).is("archived_at", null);
  if (ch !== null) pickCh = pickCh.eq("position", ch);  // L36: only that chapter's text is read
  const { data: chapters } = await pickCh.order("position").limit(10000);
  const cs = (chapters ?? []) as { id: string; work_id: string; position: number; title: string }[];
  const bodies = new Map<string, string>();
  for (let i = 0; i < cs.length; i += 200) {
    const { data: texts } = await supabase.from("chapter_texts").select("chapter_id, body_md").in("chapter_id", cs.slice(i, i + 200).map((c) => c.id));
    for (const t of (texts ?? []) as { chapter_id: string; body_md: string }[]) bodies.set(t.chapter_id, t.body_md ?? "");
  }
  return run(
    ws.map((w) => ({
      slug: w.slug, title: w.title,
      chapters: cs.filter((c) => c.work_id === w.id).map((c) => ({ position: c.position, title: c.title, body: bodies.get(c.id) ?? "" })),
    })),
    ws[0]?.title,
  );
}
