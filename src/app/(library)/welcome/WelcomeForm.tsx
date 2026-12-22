"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

export function WelcomeForm() {
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (pw.length < 10) return setMsg("Use at least 10 characters.");
        const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
        if (error) return setMsg(error.message);
        router.push("/");
      }}
      className="space-y-3"
    >
      <label htmlFor="pw" className="block font-mono text-[11px] uppercase tracking-[0.18em] text-muted">New password</label>
      <input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="w-full rounded-sm border border-timber-700 bg-stone-950/70 px-3 py-2 text-parchment" />
      <button className="rounded-sm bg-lamp px-4 py-2 font-display text-lg font-semibold text-ink">Set password & enter</button>
      <p role="status" className="font-mono text-sm text-[#f08b6b]">{msg}</p>
    </form>
  );
}
