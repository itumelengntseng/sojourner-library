import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE, isLibraryMode, MODE } from "../config";
import { cardNumberFor, demoSecret, verifyCard } from "./demo-card";
import type { Role } from "../checkout/loans";

export interface Member {
  id: string;
  name: string;
  role: Role;
  cardNumber: string;
  mode: typeof MODE;
  email?: string;
}

/** The signed-in reader for this request, or null. Cached per request. */
export const getMember = cache(async (): Promise<Member | null> => {
  if (isLibraryMode) {
    const { supabaseServer } = await import("../supabase/server");
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    const { data: profile } = await sb.from("profiles").select("display_name, role, card_number").eq("id", data.user.id).maybeSingle();
    return {
      id: data.user.id,
      name: profile?.display_name || data.user.email?.split("@")[0] || "Reader",
      role: profile?.role === "owner" ? "owner" : "guest",
      cardNumber: profile?.card_number || cardNumberFor(data.user.id),
      mode: MODE,
      email: data.user.email ?? undefined,
    };
  }
  const token = (await cookies()).get(DEMO_COOKIE)?.value;
  const card = await verifyCard(token, demoSecret());
  return card ? { id: card.id, name: card.name, role: card.role, cardNumber: cardNumberFor(card.id), mode: MODE } : null;
});

export async function requireMember(): Promise<Member> {
  const m = await getMember();
  if (!m) redirect("/card");
  return m;
}

export async function requireOwner(): Promise<Member> {
  const m = await requireMember();
  if (m.role !== "owner") redirect("/");
  return m;
}
