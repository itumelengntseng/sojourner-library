import type { Metadata } from "next";
import { requireMember } from "@/lib/auth/member";
import { getCatalog } from "@/lib/manuscripts/source";
import { canonLabel } from "@/lib/manuscripts/catalog";
import { Ledger, type LedgerWork } from "@/components/ledger/Ledger";
import { LitemaBand } from "@/components/motifs";

export const metadata: Metadata = { title: "Reading ledger" };

export default async function LedgerPage() {
  const member = await requireMember();
  const works: LedgerWork[] = (await getCatalog(member)).map((w) => ({
    slug: w.slug,
    title: w.title,
    versions: w.versions.map((v) => ({ key: v.key, edition: canonLabel(v.meta.canon_version), chapters: v.chapters })),
  }));
  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted">Kept at the desk</p>
      <h1 className="font-display text-4xl font-semibold text-lamp-soft">Your Reading Ledger</h1>
      <LitemaBand className="mb-8 mt-3 opacity-70" height={12} />
      <Ledger works={works} />
    </section>
  );
}
