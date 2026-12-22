import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isLibraryMode } from "@/lib/config";
import { requireMember } from "@/lib/auth/member";
import { WelcomeForm } from "./WelcomeForm";

export const metadata: Metadata = { title: "Welcome" };

export default async function WelcomePage() {
  const member = await requireMember();
  if (!isLibraryMode) redirect("/");
  return (
    <section className="mx-auto max-w-md px-4 py-14">
      <h1 className="font-display text-4xl text-lamp-soft">Welcome, {member.name}</h1>
      <p className="mb-6 font-display text-lg italic text-parchment-dim">Your card is {member.cardNumber}. Choose a password for the membership desk — or leave it and use emailed keys.</p>
      <WelcomeForm />
    </section>
  );
}
