import Link from "next/link";
import { requireMember } from "@/lib/auth/member";
import { getCatalog } from "@/lib/manuscripts/source";
import { Cover } from "@/components/covers/Cover";
import { Lamp, LitemaBand, LitemaField, ThresholdArch } from "@/components/motifs";
import { OnLoanStrip } from "@/components/checkout/OnLoanStrip";

export default async function FrontHall() {
  const member = await requireMember();
  const works = (await getCatalog(member)).filter((w) => w.category !== "drafts");
  return (
    <div className="relative overflow-hidden">
      <LitemaField className="pointer-events-none absolute inset-0 opacity-60" />
      <Lamp className="absolute left-1/2 top-0 h-80 w-80 -translate-x-1/2" />
      <section className="relative mx-auto max-w-6xl px-4 pb-16 pt-10">
        <ThresholdArch className="mx-auto -mb-2 h-24 w-full max-w-xl opacity-70" />
        <header className="text-center">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted">The Front Hall</p>
          <h1 className="font-display text-4xl font-semibold text-lamp-soft sm:text-5xl">The Viewing Room</h1>
          <p className="mx-auto mt-2 max-w-xl font-display text-lg italic text-parchment-dim">
            Welcome, {member.name}. Cross the threshold, choose a book, and borrow it for a while.
          </p>
        </header>
        <OnLoanStrip titles={Object.fromEntries(works.map((w) => [w.slug, w.title]))} />
        <ul className="mt-10 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4" aria-label="Books in the viewing room">
          {works.map((w, i) => (
            <li key={w.slug} className="flex flex-col items-center">
              <Link href={`/works/${w.slug}`} className="block w-full max-w-[14rem] rounded-t-[50%_12%] bg-stone-850/70 p-3 pt-6 ring-1 ring-timber-700/60 transition hover:-translate-y-1 hover:ring-lamp/60" aria-label={`${w.title} by Itumeleng Ntseng`}>
                <Cover slug={w.slug} title={w.title} series={w.series} delay={i * 2.3} />
              </Link>
              <div className="timber mt-0 h-3 w-full max-w-[15rem] rounded-sm" aria-hidden="true" />
              <p className="mt-2 font-mono text-[11px] uppercase tracking-widest text-muted">
                {w.versions.length > 1 ? "Two canons" : w.versions[0].meta.status === "placeholder" ? "Awaiting manuscript" : "One edition"}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-14 text-center">
          <Link href="/halls" className="font-display text-xl text-lamp-soft underline decoration-ochre/60 underline-offset-4 hover:decoration-lamp">Walk the halls →</Link>
        </div>
      </section>
      <LitemaBand className="relative opacity-60" tone="var(--clay)" />
    </div>
  );
}
