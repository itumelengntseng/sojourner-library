import type { Metadata } from "next";
import Link from "next/link";
import { requireMember } from "@/lib/auth/member";
import { getCatalog } from "@/lib/manuscripts/source";
import { HALLS } from "@/lib/manuscripts/catalog";
import { Shelf } from "@/components/shelf/Spine";

export const metadata: Metadata = { title: "The Halls" };

export default async function HallsPage() {
  const member = await requireMember();
  const works = await getCatalog(member);
  const halls = HALLS.filter((h) => !h.ownerOnly || member.role === "owner");
  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted">Stone corridors, timber shelves</p>
      <h1 className="font-display text-4xl font-semibold text-lamp-soft">The Halls</h1>
      <div className="mt-8 grid gap-12">
        {halls.map((h) => {
          const inHall = works.filter((w) => w.category === h.category);
          return (
            <section key={h.category} aria-labelledby={`hall-${h.category}`} className="rounded-sm bg-stone-850/60 pt-5 ring-1 ring-timber-700/40 stone-grain">
              <header className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-3">
                <h2 id={`hall-${h.category}`} className="font-display text-2xl text-parchment">
                  <Link href={`/halls/${h.category}`} className="hover:text-lamp-soft">{h.name}</Link>
                </h2>
                <p className="font-display italic text-parchment-dim">{h.note} · {inHall.length} {inHall.length === 1 ? "volume" : "volumes"}</p>
              </header>
              {inHall.length ? <Shelf works={inHall} label={h.name} /> : <p className="px-5 pb-6 font-display italic text-muted">This shelf is waiting for its books.</p>}
            </section>
          );
        })}
      </div>
    </section>
  );
}
