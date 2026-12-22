"use client";
import { useCallback, useEffect, useState } from "react";
import { useLibrary } from "@/components/LibraryProvider";
import { currentLoans } from "@/lib/store/actions";
import type { Loan } from "@/lib/store/types";

/** Loans for the reader, with expired loans returned to the shelf on load and every 30 s. */
export function useLoans() {
  const { store } = useLibrary();
  const [loans, setLoans] = useState<Loan[] | null>(null);
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(async () => {
    const t = new Date();
    setNow(t);
    setLoans(await currentLoans(store, t));
  }, [store]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh().catch(() => setLoans([]));
    const iv = setInterval(() => refresh().catch(() => {}), 30_000);
    const onChange = () => refresh().catch(() => {});
    window.addEventListener("sl:loans", onChange);
    return () => {
      clearInterval(iv);
      window.removeEventListener("sl:loans", onChange);
    };
  }, [refresh]);
  return { loans, now, refresh };
}
