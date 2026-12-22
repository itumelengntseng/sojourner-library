/** Single place that decides the runtime mode. See docs/ARCHITECTURE.md → "Two runtime modes". */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const isLibraryMode = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const MODE: "library" | "demo" = isLibraryMode ? "library" : "demo";
export const DEMO_COOKIE = "sl_card";
export const PUBLIC_PATHS = ["/card", "/auth"];
