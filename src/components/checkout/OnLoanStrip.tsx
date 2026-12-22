"use client";
import Link from "next/link";
import { isOnLoan } from "@/lib/checkout/loans";
import { useLoans } from "@/lib/hooks/useLoans";
import { DueSlip } from "./DueSlip";

export function OnLoanStrip({ titles = {} }: { titles?: Record<string, string> }) {
  const { loans, now } = useLoans();
  const active = (loans ?? []).filter((l) => isOnLoan(l, now));
  if (active.length === 0) return null;
  return (
    <section aria-labelledby="on-loan" className="mx-auto mt-8 max-w-3xl">
      <h2 id="on-loan" className="mb-3 text-center font-mono text-xs uppercase tracking-[0.3em] text-muted">On loan to you</h2>
      <ul className="grid gap-4 sm:grid-cols-2">
        {active.map((l) => (
          <li key={l.id}>
            <Link href={`/read/${l.workSlug}`} className="block transition hover:-translate-y-0.5">
              <DueSlip loan={l} title={titles[l.workSlug] ?? l.workSlug} now={now} compact />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
