import "server-only";
// L66: in library mode a card holder's reading-room settings follow them to their other devices
// (`reader_settings`, migration 0017: private to the reader). In preview mode there's no server copy.
import { parseSettings, type ReaderSettings } from "./reader";
import { supabaseServer } from "./supabase/server";

/** null: preview mode or not signed in (the browser keeps the settings). Otherwise the reader's kept settings, if any. */
export async function myReaderSettings(): Promise<{ kept: ReaderSettings | null } | null> {
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data, error } = await supabase.from("reader_settings").select("settings").eq("reader_id", auth.user.id).maybeSingle();
  if (error) return null;  // e.g. migration 0017 not applied yet: the browser keeps them, as before
  return { kept: data?.settings ? parseSettings(JSON.stringify(data.settings)) : null };
}

/** Keeps the reader's settings (checked by parseSettings first). A reset keeps the defaults as a row too, so the
 *  reader's other devices go back to the defaults when they next open the reading room. */
export async function saveMyReaderSettings(raw: unknown): Promise<boolean> {
  const supabase = await supabaseServer();
  if (!supabase) return false;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return false;
  const settings = parseSettings(JSON.stringify(raw ?? {}));
  const { error } = await supabase.from("reader_settings").upsert({ reader_id: auth.user.id, settings }, { onConflict: "reader_id" });
  return !error;
}
