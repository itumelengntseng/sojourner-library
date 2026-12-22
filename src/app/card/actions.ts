"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE, isLibraryMode } from "@/lib/config";
import { demoSecret, roleForCode, signCard } from "@/lib/auth/demo-card";

export interface CardState { error?: string; sent?: string }

function safeNext(v: FormDataEntryValue | null): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/card") ? s : "/";
}

export async function presentCard(_: CardState, form: FormData): Promise<CardState> {
  const next = safeNext(form.get("next"));
  if (isLibraryMode) {
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!email) return { error: "Write the email your invitation was sent to." };
    const { supabaseServer } = await import("@/lib/supabase/server");
    const sb = await supabaseServer();
    if (!password) {
      const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: `${site}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      // Same message either way: do not reveal who holds a card.
      if (error && !/not found|signups not allowed/i.test(error.message)) return { error: "The desk could not send a key just now. Try again shortly." };
      return { sent: "If this address holds a card, a reading-room key is on its way to it." };
    }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return { error: "That card was not recognised. Check the email and password." };
    redirect(next);
  }

  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  const code = String(form.get("code") ?? "").trim();
  const secret = demoSecret();
  if (!secret) return { error: "The desk is closed: no access code is configured (set DEMO_ACCESS_CODE)." };
  if (!name) return { error: "Write your name on the card." };
  const role = roleForCode(code);
  if (!role) return { error: "That access code does not open the library." };
  const id = `demo-${role}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const token = await signCard({ id, name, role, issuedAt: Date.now() }, secret);
  (await cookies()).set(DEMO_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.E2E !== "1",
    path: "/",
    maxAge: 30 * 24 * 3600,
  });
  redirect(next);
}

export async function leaveLibrary() {
  if (isLibraryMode) {
    const { supabaseServer } = await import("@/lib/supabase/server");
    await (await supabaseServer()).auth.signOut();
  } else {
    (await cookies()).delete(DEMO_COOKIE);
  }
  redirect("/card");
}
