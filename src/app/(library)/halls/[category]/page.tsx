import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth/member";
import { getCatalog } from "@/lib/manuscripts/source";
import { HALLS } from "@/lib/manuscripts/catalog";
import { Cover } from "@/components/covers/Cover";
import { Shelf } from "@/components/shelf/Spine";
import { formatMinutes, minutesFor } from "@/lib/reading-time/engine";
import { DEFAULT_WPM } from "@/lib/reading-time/speed";

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const hall = HALLS.find((h) => h.category === category);
  return { title: hall?.name ?? "Hall" };
}

export default async function HallPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const member = await requireMember();
  const hall = HALLS.find((h) => h.category === category);
  if (!hall || (hall.ownerOnly && member.role !== "owner")) notFound();
  const works = (await getCatalog(member)).filter((w) => w.category === category);
  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <nav aria-label="Breadcrumb" className="font-mono text-xs uppercase tracking-widest text-muted">
        <Link href="/halls" className="hover:text-lamp-soft">The Halls</Link> / {hall.name}
      </nav>
      <h1 className="mt-1 font-display text-4xl font-semibold text-lamp-soft">{hall.name}</h1>
      <p className="font-display text-lg italic text-parchment-dim">{hall.note}</p>
      <div className="mt-8 rounded-sm bg-stone-850/60 pt-5 ring-1 ring-timber-700/40 stone-grain"><Shelf works={works} label={hall.name} /></div>
      <ul className="mt-10 grid gap-6 sm:grid-cols-2">
        {works.map((w) => (
          <li key={w.slug}>
            <Link href={`/works/${w.slug}`} className="flex gap-4 rounded-sm bg-stone-850/70 p-4 ring-1 ring-timber-700/50 hover:ring-lamp/60">
              <Cover slug={w.slug} title={w.title} size="sm" still />
              <div>
                <h2 className="font-display text-xl text-parchment">{w.title}</h2>
                <p className="font-display italic text-lamp-soft">Itumeleng Ntseng</p>
                <p className="mt-2 font-mono text-xs text-parchment-dim">
                  {w.versions[0].wordCount.toLocaleString("en")} words · {w.versions[0].chapters.length} chapters · ~{formatMinutes(minutesFor(w.versions[0].wordCount, DEFAULT_WPM))}
                </p>
                {w.versions.length > 1 && <p className="font-mono text-xs text-muted">Historically-grounded & composite canons</p>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {works.length === 0 && <p className="mt-6 font-display italic text-muted">This shelf is waiting for its books.</p>}
    </section>
  );
}
