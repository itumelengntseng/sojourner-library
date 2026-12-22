import Link from "next/link";
import type { Work } from "@/lib/manuscripts/types";
import { COVERS } from "@/components/covers/Cover";

/** A book spine standing on a timber shelf. Height varies a little with length. */
export function Spine({ work }: { work: Work }) {
  const words = work.versions[0].wordCount;
  const h = 11 + Math.min(4, Math.round(words / 12000));
  const band = COVERS[work.slug]?.band ?? "var(--stone-500)";
  return (
    <Link
      href={`/works/${work.slug}`}
      className="group relative flex w-14 shrink-0 flex-col items-center justify-between rounded-t-[3px] border border-black/40 px-1 py-3 shadow-[inset_-6px_0_10px_rgba(0,0,0,.35),inset_3px_0_4px_rgba(255,255,255,.08)] transition hover:-translate-y-2 focus-visible:-translate-y-2 sm:w-16"
      style={{ height: `${h}rem`, background: `linear-gradient(90deg, ${band}, color-mix(in srgb, ${band} 55%, black))` }}
      aria-label={`${work.title} by Itumeleng Ntseng`}
    >
      <span aria-hidden="true" className="h-[2px] w-8 bg-lamp-soft/70" />
      <span className="font-display text-sm font-semibold leading-tight text-parchment [writing-mode:vertical-rl] [text-orientation:mixed] rotate-180">
        {work.title}
      </span>
      <span className="font-display text-[10px] italic text-lamp-soft [writing-mode:vertical-rl] rotate-180">I. Ntseng</span>
    </Link>
  );
}

export function Shelf({ works, label }: { works: Work[]; label: string }) {
  return (
    <div>
      <ul aria-label={label} className="flex min-h-[16rem] flex-wrap items-end gap-1.5 px-4">
        {works.map((w) => (
          <li key={w.slug}><Spine work={w} /></li>
        ))}
      </ul>
      <div className="timber h-4 rounded-sm" aria-hidden="true" />
    </div>
  );
}
