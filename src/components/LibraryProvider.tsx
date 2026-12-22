"use client";
import { createContext, useContext, useMemo } from "react";
import { LocalStore } from "@/lib/store/local";
import type { LibraryStore, Role } from "@/lib/store/types";

export interface ClientMember { id: string; name: string; role: Role; mode: "demo" | "library" }

interface Ctx { member: ClientMember; store: LibraryStore }
const LibraryCtx = createContext<Ctx | null>(null);

const noopKV = { getItem: () => null, setItem: () => {} };
function browserKV() {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  } catch {
    /* blocked storage */
  }
  return noopKV;
}

export function LibraryProvider({ member, children }: { member: ClientMember; children: React.ReactNode }) {
  const store = useMemo<LibraryStore>(() => {
    if (member.mode === "library") {
      // Loaded lazily so demo builds don't need Supabase at runtime.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { SupabaseStore } = require("@/lib/store/supabase") as typeof import("@/lib/store/supabase");
      return new SupabaseStore(member.id);
    }
    return new LocalStore(browserKV(), member.id);
  }, [member.id, member.mode]);
  return <LibraryCtx.Provider value={{ member, store }}>{children}</LibraryCtx.Provider>;
}

export function useLibrary(): Ctx {
  const c = useContext(LibraryCtx);
  if (!c) throw new Error("useLibrary outside LibraryProvider");
  return c;
}
