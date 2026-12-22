import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "../config";

/** Service-role client. Server-only; used solely for sending invitations from the owner's room. */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
