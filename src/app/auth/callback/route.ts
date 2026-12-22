import { NextResponse, type NextRequest } from "next/server";
import { isLibraryMode } from "@/lib/config";

/** Magic-link / PKCE return: exchange the code for a session. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";
  if (isLibraryMode && code) {
    const { supabaseServer } = await import("@/lib/supabase/server");
    const { error } = await (await supabaseServer()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL("/card?error=" + encodeURIComponent("That key has expired. Ask for a new one."), url.origin));
}
