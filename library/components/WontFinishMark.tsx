import Link from "next/link";

// L21: in the ledger's Hours per book, an open loan that won't finish before it's due at the reader's usual pace
// (the due-date slip's own verdict, L19), with the way to the work's loan desk to renew it (or return and borrow again).
export function WontFinishMark({ slug, title, line, renewalsLeft }: { slug: string; title: string; line: string; renewalsLeft: number }) {
  return (
    <p data-wont-finish className="mt-0.5 font-sans text-xs text-paper/80">
      <span className="mr-1.5 inline-block -rotate-2 rounded-sm border border-ember px-1.5 py-0.5 align-middle font-mono text-[0.65rem] uppercase tracking-wider text-ember">Won&apos;t finish in time</span>{" "}
      <span className="text-sandstone">{line.replace(/ Renew it for more time\.$/, "")} </span>
      <Link href={`/works/${slug}#loan-desk`} className="text-lamplight underline underline-offset-2">
        {renewalsLeft > 0 ? "Renew it at the loan desk" : "No renewals left: see the loan desk"}<span className="sr-only"> for {title}</span>
      </Link>
    </p>
  );
}
