import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { isLibraryMode } from "@/lib/config";

/** Invitation / email OTP links (token_hash flow). Invited readers land on /card/welcome to set a password. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const token_hash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  if (isLibraryMode && token_hash && type) {
    const { supabaseServer } = await import("@/lib/supabase/server");
    const { error } = await (await supabaseServer()).auth.verifyOtp({ type, token_hash });
    if (!error) return NextResponse.redirect(new URL(type === "invite" || type === "recovery" ? "/welcome" : "/", url.origin));
  }
  return NextResponse.redirect(new URL("/card?error=" + encodeURIComponent("That invitation link is no longer valid."), url.origin));
}
