import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MODE } from "@/lib/config";
import { getMember } from "@/lib/auth/member";
import { LitemaBand, LitemaField, Lamp, ThresholdArch } from "@/components/motifs";
import { CardForm } from "./CardForm";

export const metadata: Metadata = { title: "Membership desk" };

export default async function CardPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  if (await getMember()) redirect("/");
  const { next = "/", error } = await searchParams;
  return (
    <main id="main" className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-12">
      <LitemaField className="absolute inset-0" />
      <Lamp className="absolute left-1/2 top-0 h-72 w-72 -translate-x-1/2" />
      <div className="relative w-full max-w-md">
        <ThresholdArch className="mx-auto -mb-2 w-full max-w-[26rem] opacity-80" />
        <section
          aria-labelledby="card-title"
          className="relative rotate-[-0.6deg] rounded-md bg-parchment p-6 text-ink shadow-[0_30px_60px_-20px_rgba(0,0,0,.8)] sm:p-8"
          style={{ backgroundImage: "linear-gradient(transparent 0 calc(100% - 1px), rgb(29 25 21 / .06) 0)", backgroundSize: "100% 1.75rem" }}
        >
          <LitemaBand className="absolute inset-x-0 top-0 rounded-t-md" tone="var(--clay)" height={14} />
          <header className="mb-6 mt-3 flex items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink/70">Reader&apos;s membership card</p>
              <h1 id="card-title" className="font-display text-3xl font-semibold leading-tight">The Sojourner Library</h1>
              <p className="font-display text-base italic text-ink/75">The works of Itumeleng Ntseng</p>
            </div>
            <div aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-clay/70 font-display text-xl text-clay">SL</div>
          </header>
          {error && <p role="alert" className="mb-3 font-mono text-sm text-[#8a2f17]">{error}</p>}
          <CardForm mode={MODE} next={next} />
          <p className="mt-6 font-mono text-[11px] leading-relaxed text-ink/70">
            Admission by invitation only. {MODE === "demo" && "Demo desk — placeholder texts only."}
          </p>
        </section>
      </div>
    </main>
  );
}
