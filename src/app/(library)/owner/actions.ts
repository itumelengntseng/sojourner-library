"use server";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/member";
import { isLibraryMode } from "@/lib/config";
import { checkUpload, normaliseEmail } from "@/lib/owner/upload";
import { usesStorage } from "@/lib/manuscripts/source";

export interface ShelveState { ok?: string; error?: string; preview?: { title: string; edition: string; words: number; chapters: number } }

export async function shelveManuscript(_: ShelveState, form: FormData): Promise<ShelveState> {
  await requireOwner();
  const file = form.get("manuscript");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a Markdown file to shelve." };
  const check = checkUpload(file.name, await file.text(), file.size);
  if (!check.ok) return { error: check.error };
  const s = check.summary;
  const preview = { title: s.meta.title, edition: s.meta.canon_version ?? "single edition", words: s.wordCount, chapters: s.chapters.length };
  if (!usesStorage()) {
    return {
      preview,
      ok: "The manuscript is valid. This desk is not connected to Supabase Storage, so it was checked but not shelved — add the file to content/manuscripts/ or connect Storage (see docs/SETUP.md).",
    };
  }
  const { supabaseServer } = await import("@/lib/supabase/server");
  const sb = await supabaseServer();
  // upsert: re-uploading replaces the text of the same work/canon (never deletes other manuscripts)
  const up = await sb.storage.from("manuscripts").upload(check.storagePath, new Blob([check.text], { type: "text/markdown" }), { upsert: true, contentType: "text/markdown" });
  if (up.error) return { error: `Storage refused the file: ${up.error.message}` };
  const row = await sb.from("manuscripts").upsert(
    {
      key: s.key,
      work_slug: s.meta.work,
      canon_version: s.meta.canon_version ?? null,
      category: s.meta.category,
      visibility: s.meta.visibility,
      storage_path: check.storagePath,
      summary: s,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (row.error) return { error: `The catalog could not be updated: ${row.error.message}` };
  revalidatePath("/", "layout");
  return { preview, ok: `Shelved “${s.meta.title}” (${preview.edition}).` };
}

export interface InviteState { ok?: string; error?: string }

export async function inviteReader(_: InviteState, form: FormData): Promise<InviteState> {
  const owner = await requireOwner();
  const email = normaliseEmail(String(form.get("email") ?? ""));
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const role = form.get("role") === "owner" ? "owner" : "guest";
  if (!email) return { error: "Write a valid email address." };
  if (!isLibraryMode) return { error: "Invitations need Supabase. On the demo desk, share the guest access code instead." };
  const { supabaseServer } = await import("@/lib/supabase/server");
  const { error } = await (await supabaseServer()).from("invites").upsert({ email, role, display_name: name || null, invited_by: owner.id });
  if (error) return { error: `Could not record the invitation: ${error.message}` };
  const { supabaseAdmin } = await import("@/lib/supabase/admin");
  const admin = supabaseAdmin();
  if (!admin) return { ok: `Invitation recorded for ${email}. To email it, add SUPABASE_SERVICE_ROLE_KEY (see docs/SETUP.md) or invite them from the Supabase dashboard.` };
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const res = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${site}/auth/callback?next=/welcome` });
  if (res.error) return { error: `The invitation email could not be sent: ${res.error.message}` };
  return { ok: `A membership card is on its way to ${email}.` };
}
