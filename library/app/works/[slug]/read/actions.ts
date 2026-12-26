"use server";

import { addHighlight, addNote, findInLoan, removeAnnotation, saveBookmark, type FindReply } from "@/lib/readingRoom";
import type { Highlight, MarginNote } from "@/lib/reader";
import { saveMyReaderSettings } from "@/lib/readerSettingsStore";

export async function bookmarkAction(slug: string, position: number, wordOffset: number): Promise<boolean> {
  return saveBookmark(slug, position, wordOffset);
}

export async function noteAction(slug: string, position: number, anchor: number, body: string): Promise<MarginNote | null> {
  return addNote(slug, position, anchor, body);
}

export async function highlightAction(slug: string, position: number, start: number, end: number, colour: string): Promise<Highlight | null> {
  return addHighlight(slug, position, start, end, colour);
}

export async function removeAction(kind: "notes" | "highlights", id: string): Promise<boolean> {
  if (kind !== "notes" && kind !== "highlights") return false;
  return removeAnnotation(kind, id);
}

/** L27: find words in the work on loan (or, for the Keeper, the proof copy). */
export async function findAction(slug: string, query: string, proof: boolean, only?: number): Promise<FindReply> {
  if (typeof slug !== "string" || typeof query !== "string") return { ok: false, error: "Write a word or a short phrase, 2 to 60 characters." };
  if (only !== undefined && (typeof only !== "number" || !Number.isInteger(only))) return { ok: false, error: "No such chapter." };
  return findInLoan(slug, query, proof === true, only);
}

/** L66: keep a card holder's reading settings for their other devices (library mode; checked by parseSettings). */
export async function saveSettingsAction(settings: unknown): Promise<boolean> {
  return saveMyReaderSettings(settings);
}
