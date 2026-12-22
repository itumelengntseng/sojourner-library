"use client";
import { useCallback, useEffect, useState } from "react";
import { useLibrary } from "@/components/LibraryProvider";
import { estimateWpm, type SpeedEstimate } from "@/lib/reading-time/speed";
import { typicalDailyMinutes, DEFAULT_DAILY_MINUTES } from "@/lib/reading-time/engine";
import type { Bookmark, ReadingSession } from "@/lib/store/types";

export interface ReadingProfile {
  speed: SpeedEstimate;
  typicalMinutesPerDay: number;
  sessions: ReadingSession[];
  bookmarks: Bookmark[];
  ready: boolean;
}

const initial: ReadingProfile = {
  speed: { wpm: 230, sessionsUsed: 0, basis: "default" },
  typicalMinutesPerDay: DEFAULT_DAILY_MINUTES,
  sessions: [],
  bookmarks: [],
  ready: false,
};

export function useReadingProfile() {
  const { store } = useLibrary();
  const [p, setP] = useState<ReadingProfile>(initial);
  const refresh = useCallback(async () => {
    const [sessions, bookmarks] = await Promise.all([store.listSessions(), store.listBookmarks()]);
    setP({ speed: estimateWpm(sessions), typicalMinutesPerDay: typicalDailyMinutes(sessions, new Date()), sessions, bookmarks, ready: true });
  }, [store]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh().catch(() => setP((x) => ({ ...x, ready: true })));
  }, [refresh]);
  return { ...p, refresh };
}
