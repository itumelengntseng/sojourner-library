import Link from "next/link";
import type { Member } from "@/lib/auth/member";
import { leaveLibrary } from "@/app/card/actions";
import { LitemaBand } from "@/components/motifs";

export function Header({ member }: { member: Member }) {
  const links = [
    { href: "/", label: "Front Hall" },
    { href: "/halls", label: "Halls" },
    { href: "/lineage", label: "Lineage" },
    { href: "/ledger", label: "Ledger" },
    ...(member.role === "owner" ? [{ href: "/owner", label: "Owner's room" }] : []),
  ];
  return (
    <header className="relative z-20 border-b border-timber-700/60 bg-stone-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="font-display text-xl font-semibold tracking-wide text-lamp-soft sm:text-2xl">
          The Sojourner Library
        </Link>
        <nav aria-label="Library" className="order-3 w-full sm:order-none sm:w-auto">
          <ul className="flex gap-4 font-display text-base text-parchment-dim sm:gap-5 sm:text-lg">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-lamp-soft">{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <p className="hidden text-right font-mono text-[11px] uppercase leading-tight tracking-widest text-muted sm:block">
            <span className="block text-parchment-dim normal-case tracking-normal" data-testid="member-name">{member.name}</span>
            {member.cardNumber} · {member.role === "owner" ? "Founder" : "Reader"}
          </p>
          <form action={leaveLibrary}>
            <button className="rounded-sm border border-timber-500/70 px-3 py-1 font-display text-sm text-parchment-dim hover:border-lamp hover:text-lamp-soft">
              Leave
            </button>
          </form>
        </div>
      </div>
      {member.mode === "demo" && (
        <p className="bg-timber-800/70 px-4 py-1 text-center font-mono text-[11px] tracking-wide text-parchment-dim">
          Demo desk · placeholder texts · your reading record is kept in this browser only
        </p>
      )}
      <LitemaBand className="absolute -bottom-[10px] left-0 opacity-70" height={10} />
    </header>
  );
}
