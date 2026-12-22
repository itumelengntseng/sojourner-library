"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { activeLoanFor, canRenew, PERIODS, type LoanPeriod } from "@/lib/checkout/loans";
import { borrow, giveBack, renew } from "@/lib/store/actions";
import { useLibrary } from "@/components/LibraryProvider";
import { useLoans } from "@/lib/hooks/useLoans";
import { DueSlip } from "./DueSlip";

export function CheckoutPanel({ workSlug, title, readHref }: { workSlug: string; title: string; readHref: string }) {
  const { store, member } = useLibrary();
  const { loans, now, refresh } = useLoans();
  const router = useRouter();
  const [period, setPeriod] = useState<LoanPeriod>("evening");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!loans) return <div className="h-40 animate-pulse rounded-sm bg-stone-850" aria-hidden="true" />;
  const loan = activeLoanFor(loans, workSlug, now);

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
      after?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong at the desk.");
    } finally {
      setBusy(false);
    }
  };

  if (loan) {
    const r = canRenew(loan, member.role, now);
    return (
      <div className="space-y-3">
        <DueSlip loan={loan} title={title} now={now} />
        <div className="flex flex-wrap gap-2">
          <a href={readHref} className="rounded-sm bg-lamp px-4 py-2 font-display text-lg font-semibold text-ink hover:bg-lamp-soft">Open the book</a>
          <button disabled={busy || !r.ok} onClick={() => act(() => renew(store, workSlug, member.role))} className="rounded-sm border border-timber-300/70 px-3 py-2 font-display text-parchment hover:border-lamp disabled:opacity-50" title={r.ok ? undefined : r.reason}>Renew</button>
          <button disabled={busy} onClick={() => act(() => giveBack(store, workSlug))} className="rounded-sm px-3 py-2 font-display text-parchment-dim underline-offset-4 hover:underline">Return to shelf</button>
        </div>
        {!r.ok && <p className="font-mono text-xs text-muted">{r.reason}</p>}
        {error && <p role="alert" className="font-mono text-sm text-[#f08b6b]">{error}</p>}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        act(() => borrow(store, workSlug, period), () => router.push(readHref));
      }}
      className="rounded-sm bg-stone-850/80 p-4 ring-1 ring-timber-700/60"
    >
      <fieldset>
        <legend className="font-display text-xl text-parchment">Borrow this book</legend>
        <p className="mb-3 font-mono text-xs text-muted">When the loan ends it returns to the shelf. Your bookmark stays.</p>
        <div className="grid grid-cols-2 gap-2">
          {PERIODS.map((p) => (
            <label key={p.id} className={`cursor-pointer rounded-sm border px-3 py-2 ${period === p.id ? "border-lamp bg-lamp/10" : "border-timber-700 hover:border-timber-300"}`}>
              <input type="radio" name="period" value={p.id} checked={period === p.id} onChange={() => setPeriod(p.id)} className="sr-only" />
              <span className="block font-display text-lg text-parchment">{p.label}</span>
              <span className="block font-mono text-[11px] text-parchment-dim">{p.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <button disabled={busy} className="mt-3 w-full rounded-sm bg-lamp px-4 py-2.5 font-display text-lg font-semibold text-ink hover:bg-lamp-soft disabled:opacity-60">
        {busy ? "Stamping the slip…" : "Check out"}
      </button>
      {error && <p role="alert" className="mt-2 font-mono text-sm text-[#f08b6b]">{error}</p>}
    </form>
  );
}
