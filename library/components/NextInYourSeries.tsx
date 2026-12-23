import Link from "next/link";
import { formatDuration } from "@/lib/engine/readingTime";
import type { NextInSeries } from "@/lib/yourSeries";

/**
 * L16: by the front-hall door — a work of a series read to the end, and the next one not yet begun:
 * one quiet line naming it, with its reading time at the reader's pace. Nothing otherwise.
 */
export function NextInYourSeries({ item }: { item: { series: string; next: NextInSeries } | null }) {
  if (!item) return null;
  return (
    <p className="mx-auto mt-8 max-w-md text-center font-sans text-xs text-sandstone" data-next-in-series>
      <span className="text-lamplight">Next in your series</span> <span className="text-paper/80">{item.series}</span>:{" "}
      <Link href={`/works/${item.next.slug}`} className="text-paper underline underline-offset-2 hover:text-lamplight">{item.next.title}</Link>
      {" "}· about {formatDuration(item.next.minutesLeft)} at your pace
    </p>
  );
}
