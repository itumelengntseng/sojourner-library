import Link from "next/link";
import { formatDuration } from "@/lib/engine/readingTime";
import type { YourSeriesRow } from "@/lib/yourSeries";

// L14: the ledger's "Your series" — one line for each series the reader has begun.
export function YourSeries({ rows }: { rows: YourSeriesRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="your-series" className="mt-12" data-your-series>
      <h2 id="your-series" className="text-xl text-paper">Your series</h2>
      <p className="font-sans text-xs text-sandstone">Each series you have begun, with the time left at your pace.</p>
      <ul className="mt-3 divide-y divide-timber-dark/70 border-y border-timber-dark/70">
        {rows.map((r) => (
          <li key={r.series} className="py-3" data-series-row>
            <p className="text-paper">{r.series}</p>
            <p className="font-sans text-xs text-sandstone">
              {r.finished} of {r.works} works finished · {r.percent}% of its words read
              {r.next ? <> · about {formatDuration(r.minutesLeft)} left at your pace</> : <> · you have read the whole series</>}
            </p>
            {/* a quiet bar for the share read; the number above carries it for screen readers */}
            <span aria-hidden="true" className="mt-1 block h-1 w-full max-w-xs rounded-full bg-timber-dark/70"><span className="block h-1 rounded-full bg-timber" style={{ width: `${r.percent}%` }} /></span>
            {r.next && (
              <p className="mt-1 font-sans text-xs text-paper/80">
                {r.next.started ? "Continue with" : "Next in the series:"} <Link href={`/works/${r.next.slug}`} className="text-lamplight underline underline-offset-2">{r.next.title}</Link>
                <span className="text-sandstone"> · {r.next.minutesLeft > 0 ? `about ${formatDuration(r.next.minutesLeft)}${r.next.started ? " left" : ""}` : "at the end"}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
