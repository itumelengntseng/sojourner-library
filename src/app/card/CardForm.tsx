"use client";
import { useActionState } from "react";
import { presentCard, type CardState } from "./actions";

const field = "w-full border-0 border-b border-dashed border-ink/40 bg-transparent px-0 py-1.5 font-mono text-base text-ink placeholder:text-ink/45 focus:border-ink focus:outline-none focus:ring-0";
const label = "block font-mono text-[11px] uppercase tracking-[0.18em] text-ink/70";

export function CardForm({ mode, next }: { mode: "demo" | "library"; next: string }) {
  const [state, action, pending] = useActionState<CardState, FormData>(presentCard, {});
  return (
    <form action={action} className="space-y-4" aria-describedby="card-status">
      <input type="hidden" name="next" value={next} />
      {mode === "demo" ? (
        <>
          <div>
            <label htmlFor="name" className={label}>Reader&apos;s name</label>
            <input id="name" name="name" autoComplete="name" required maxLength={40} className={field} placeholder="Your name" />
          </div>
          <div>
            <label htmlFor="code" className={label}>Access code</label>
            <input id="code" name="code" type="password" required className={field} placeholder="Given with your invitation" />
          </div>
        </>
      ) : (
        <>
          <div>
            <label htmlFor="email" className={label}>Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required className={field} />
          </div>
          <div>
            <label htmlFor="password" className={label}>Password <span className="normal-case tracking-normal">(leave blank for an emailed key)</span></label>
            <input id="password" name="password" type="password" autoComplete="current-password" className={field} />
          </div>
        </>
      )}
      <div id="card-status" role="status" aria-live="polite" className="min-h-5 font-mono text-sm">
        {state.error && <p className="text-[#8a2f17]">{state.error}</p>}
        {state.sent && <p className="text-[#2f5a1f]">{state.sent}</p>}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-sm bg-ink px-4 py-2.5 font-display text-lg tracking-wide text-parchment transition hover:bg-timber-800 disabled:opacity-60"
      >
        {pending ? "Checking the register…" : "Present card & enter"}
      </button>
    </form>
  );
}
