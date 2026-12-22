import type { Metadata } from "next";
import { requireMember } from "@/lib/auth/member";
import { loadLineage } from "@/lib/lineage/source";
import { LineageExplorer } from "@/components/lineage/LineageExplorer";
import { LitemaBand } from "@/components/motifs";

export const metadata: Metadata = { title: "Lineage" };

export default async function LineagePage() {
  const member = await requireMember();
  const { lineage, problems } = await loadLineage(member.role === "owner");
  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted">The courtyard wall</p>
      <h1 className="font-display text-4xl font-semibold text-lamp-soft">The Ntseng Lineage</h1>
      <p className="font-display text-lg italic text-parchment-dim">Across the eras, as written by Itumeleng Ntseng.</p>
      <LitemaBand className="mb-6 mt-3 opacity-70" height={12} />
      {problems.length > 0 && (
        <div role="alert" className="mb-4 rounded-sm bg-clay/20 p-3 font-mono text-xs text-parchment">
          <p className="mb-1 font-bold">The lineage file has problems (only you can see this):</p>
          <ul className="list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      <LineageExplorer lineage={lineage} />
    </section>
  );
}
