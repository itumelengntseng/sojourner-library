import { loanStatus, periodInfo, timeUntilDue, type Loan } from "@/lib/checkout/loans";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The paper due-date slip glued inside the cover. */
export function DueSlip({ loan, title, now, compact = false }: { loan: Loan; title: string; now: Date; compact?: boolean }) {
  const status = loanStatus(loan, now);
  return (
    <div
      data-testid="due-slip"
      className={`relative rotate-[0.4deg] bg-parchment text-ink shadow-[0_12px_24px_-10px_rgba(0,0,0,.8)] ${compact ? "p-3" : "p-4"}`}
      style={{ backgroundImage: "repeating-linear-gradient(transparent 0 23px, rgb(29 25 21 / .12) 23px 24px)" }}
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/70">Date due · The Sojourner Library</p>
      <p className={`font-display font-semibold ${compact ? "text-base" : "text-lg"}`}>{title}</p>
      <p className="font-mono text-sm">
        Borrowed {fmt(loan.borrowedAt)} · {periodInfo(loan.period).label.toLowerCase()}
      </p>
      <p className="mt-1 font-mono text-base">
        <span className="mr-2 inline-block -rotate-3 border-2 border-clay px-1.5 py-0.5 text-[13px] font-bold uppercase tracking-wider text-clay">
          {status === "returned" ? "Returned" : status === "expired" ? "Overdue" : "Due"}
        </span>
        <time dateTime={loan.dueAt} data-testid="due-at">{fmt(loan.dueAt)}</time>
      </p>
      {(status === "active" || status === "due-soon") && (
        <p className={`mt-1 font-mono text-xs ${status === "due-soon" ? "font-bold text-[#8a2f17]" : "text-ink/70"}`}>
          {timeUntilDue(loan, now)} left{loan.renewals ? ` · renewed ${loan.renewals}×` : ""}
        </p>
      )}
    </div>
  );
}
