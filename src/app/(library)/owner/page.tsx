import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/member";
import { isLibraryMode } from "@/lib/config";
import { getCatalog, usesStorage } from "@/lib/manuscripts/source";
import { canonLabel } from "@/lib/manuscripts/catalog";
import { LitemaBand } from "@/components/motifs";
import { InviteForm, ShelveForm } from "./OwnerForms";

export const metadata: Metadata = { title: "Owner's room" };

export default async function OwnerPage() {
  const owner = await requireOwner();
  const works = await getCatalog(owner);
  let members: { display_name: string; role: string; card_number: string }[] = [];
  if (isLibraryMode) {
    const { supabaseServer } = await import("@/lib/supabase/server");
    const { data } = await (await supabaseServer()).from("profiles").select("display_name, role, card_number").order("created_at");
    members = data ?? [];
  }
  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted">Behind the desk</p>
      <h1 className="font-display text-4xl font-semibold text-lamp-soft">The Owner&apos;s Room</h1>
      <p className="font-display text-lg italic text-parchment-dim">Manuscript source: {usesStorage() ? "private Supabase Storage" : "local placeholder shelf"} · Mode: {isLibraryMode ? "library" : "demo"}</p>
      <LitemaBand className="mb-8 mt-3 opacity-70" height={12} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ShelveForm />
        <InviteForm enabled={isLibraryMode} />
      </div>
      <section aria-labelledby="catalog" className="mt-10">
        <h2 id="catalog" className="mb-3 font-display text-2xl text-lamp-soft">The catalogue</h2>
        <table className="w-full text-left font-serif text-sm">
          <thead className="font-mono text-[10px] uppercase tracking-[0.15em] text-muted"><tr><th className="py-1 font-normal">Work</th><th className="font-normal">Edition</th><th className="font-normal">Words</th><th className="font-normal">Status</th><th className="font-normal">Shown to</th></tr></thead>
          <tbody className="divide-y divide-timber-700/40">
            {works.flatMap((w) => w.versions.map((v) => (
              <tr key={v.key}>
                <td className="py-1.5 text-parchment">{w.title}</td>
                <td className="text-parchment-dim">{canonLabel(v.meta.canon_version)}</td>
                <td className="font-mono text-parchment-dim">{v.wordCount.toLocaleString("en")}</td>
                <td className="font-mono text-parchment-dim">{v.meta.status}</td>
                <td className="font-mono text-parchment-dim">{v.meta.visibility === "owner" ? "owner only" : "all readers"}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </section>
      {isLibraryMode && (
        <section aria-labelledby="members" className="mt-10">
          <h2 id="members" className="mb-3 font-display text-2xl text-lamp-soft">Card holders</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {members.map((m) => (
              <li key={m.card_number + m.display_name} className="rounded-sm bg-parchment px-3 py-2 font-mono text-sm text-ink">{m.display_name} · {m.card_number} · {m.role}</li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
