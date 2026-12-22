"use client";
export type Theme = "light" | "sepia" | "dark";
export type Mode = "scroll" | "paged";
export interface ReaderPrefs { theme: Theme; mode: Mode; fontScale: number }
export const DEFAULT_PREFS: ReaderPrefs = { theme: "sepia", mode: "scroll", fontScale: 1 };
const KEY = "sl:reader-prefs";

export function loadPrefs(): ReaderPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      theme: ["light", "sepia", "dark"].includes(v.theme) ? v.theme : DEFAULT_PREFS.theme,
      mode: v.mode === "paged" ? "paged" : "scroll",
      fontScale: typeof v.fontScale === "number" ? Math.min(1.6, Math.max(0.8, v.fontScale)) : 1,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}
export function savePrefs(p: ReaderPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export const THEMES: Record<Theme, { label: string; bg: string; fg: string; dim: string; mark: string; rule: string }> = {
  light: { label: "Light", bg: "#fbf7ef", fg: "#1d1915", dim: "#5b5247", mark: "rgb(240 185 85 / .45)", rule: "#e3d9c6" },
  sepia: { label: "Sepia", bg: "#f1e4c8", fg: "#2b2118", dim: "#5e4d3b", mark: "rgb(200 135 47 / .38)", rule: "#d9c6a0" },
  dark: { label: "Dark", bg: "#171310", fg: "#e9dfcb", dim: "#a89a85", mark: "rgb(240 185 85 / .28)", rule: "#3a3029" },
};
