"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { groupLines, lineAt, nearestLine, parseRgb, rulerBand, stepLine, type RulerLine } from "@/lib/readingRuler";
import { canGoFullScreen, fullScreenLabel, FULL_SCREEN_REFUSED } from "@/lib/fullScreen";
import { keepScreenOn, wakeLockSupported, WAKE_MESSAGES, type WakeNavigator } from "@/lib/wakeLock";
import { edgeTapDirection, edgeWidth, TAP_CONTROLS } from "@/lib/edgeTap";
import { actionForKey, shortcutsFor, type ReaderKeyAction } from "@/lib/readerKeys";
import { bookmarkAction, highlightAction, noteAction, removeAction, saveSettingsAction } from "@/app/works/[slug]/read/actions";
import {
  bookmarkOffset, cleanNote, DEFAULT_SETTINGS, LINE_HEIGHT, LINE_SPACING_NAME, nextLineSpacing, FONT_MAX, FONT_MIN, HIGHLIGHT_CLASSES, HIGHLIGHT_COLOURS,
  normaliseSelection, notesByParagraph, paragraphAtWord, parseSettings, resetPlan, RESET_UNDO_MS, startingSettings, nextTextWidth, TEXT_WIDTH_NAME, TEXT_WIDTH_REM, segmentParagraph, splitParagraphs,
  FOCUS_RING, THEME_CLASSES, type Highlight, type HighlightColour, type MarginNote, type ReaderSettings,
} from "@/lib/reader";
import type { ReadingData } from "@/lib/readingRoom";
import { formatDuration, minutesFor } from "@/lib/engine/readingTime";
import { useSessionTracker } from "./useSessionTracker";
import { AskLibrarian } from "./AskLibrarian";
import { highlightSavedStatus, liveBookCount, noteSavedStatus, previewBookCount, previewByChapter, removedStatus, shortNotesLine, notesInChaptersLine, sumCounts, elsewhereLine, type AnnotationCount } from "@/lib/notesCount";
import { librarianFacts, roomLoan } from "@/lib/librarian";
import { wordsBeforeChapter } from "@/lib/reader";
import { outsideCanonNote } from "@/lib/canon";
import { EndOfChapter } from "./EndOfChapter";
import { ChapterProgress } from "./ChapterProgress";
import { DueWithinHour } from "./DueWithinHour";
import { JustBorrowedLine } from "./JustBorrowedLine";
import { stampDate } from "@/lib/loanDesk";
import { FindInWork } from "./FindInWork";
import { findQuery, findRanges, findRunChapter, findRunLabel, parseFindRun, splitAtRanges, stepFindRun, FIND_MARK_KEY, FIND_MARK_MS, FIND_RUN_KEY, type FindRun } from "@/lib/engine/find";

const SETTINGS_KEY = "soj:reader-settings";
const annKey = (slug: string, pos: number) => `soj:ann:${slug}:${pos}`;

function readLocal(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeLocal(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* private mode: keep in memory */ }
}

const btn = "rounded px-2.5 py-1.5 font-sans text-xs uppercase tracking-wider";

export function ReaderView({ slug, data, wpm, minutesPerDay, readPositions = [], finishedAt, firstRead, readMs, bookAnnotations, chapterAnnotations, keptSettings }: { keptSettings?: { kept: ReaderSettings | null } | null; slug: string; data: ReadingData; wpm: number; minutesPerDay: number; readPositions?: number[]; finishedAt?: number; firstRead?: number; readMs?: number; bookAnnotations?: { notes: number; highlights: number } | null; chapterAnnotations?: Record<number, AnnotationCount> | null }) {
  const { chapter, chapters } = data;
  const paras = useMemo(() => splitParagraphs(chapter.body), [chapter.body]);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [notes, setNotes] = useState<MarginNote[]>(data.notes);
  const [highlights, setHighlights] = useState<Highlight[]>(data.highlights);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const [drafting, setDrafting] = useState<{ anchor: number; text: string } | null>(null);
  const [status, setStatus] = useState("");
  const textRef = useRef<HTMLDivElement>(null);
  const preview = data.mode === "preview";
  const proof = data.mode === "proof";
  const base = proof ? `/works/${slug}/proof` : `/works/${slug}/read`;
  const behind = useSessionTracker({ slug, position: chapter.position, paras, textRef, record: !proof });
  const chapterWords = chapters.find((c) => c.position === chapter.position)?.words ?? 0;
  const left = minutesFor(Math.max(0, chapterWords - behind), wpm);
  // C57: what's left of the whole book — the rest of this chapter plus every chapter after it.
  const bookLeft = minutesFor(Math.max(0, chapterWords - behind) + chapters.filter((c) => c.position > chapter.position).reduce((a, c) => a + c.words, 0), wpm);

  // Settings and (in preview) annotations live in this browser.
  useEffect(() => {
    // L66: a signed-in card holder's kept settings win (and this browser takes them); see startingSettings
    const start = startingSettings(parseSettings(readLocal(SETTINGS_KEY)), keptSettings);
    setSettings(start.settings);
    writeLocal(SETTINGS_KEY, JSON.stringify(start.settings));
    if (start.keepLocal) void saveSettingsAction(start.settings);
    if (preview && !proof) {
      try {
        const saved = JSON.parse(readLocal(annKey(slug, chapter.position)) ?? "{}") as { notes?: MarginNote[]; highlights?: Highlight[] };
        if (Array.isArray(saved.notes)) setNotes(saved.notes);
        if (Array.isArray(saved.highlights)) setHighlights(saved.highlights);
      } catch { /* ignore a damaged entry */ }
    }
  }, [preview, proof, slug, chapter.position]);

  // C197: own notes and highlights per chapter for the Contents drawer — this browser's (preview, re-read as this chapter changes)
  // or the server's (library); this chapter always counts what's on the page now.
  const [localByChapter, setLocalByChapter] = useState<Record<number, AnnotationCount>>({});
  const positionsKey = chapters.map((c) => c.position).join(",");
  useEffect(() => {
    if (preview && !proof) setLocalByChapter(previewByChapter(slug, positionsKey ? positionsKey.split(",").map(Number) : [], readLocal));
  }, [preview, proof, slug, positionsKey, notes, highlights]);
  const chapterCount = (position: number): AnnotationCount | undefined => proof ? undefined
    : position === chapter.position ? { notes: notes.length, highlights: highlights.length }
    : preview ? localByChapter[position] : chapterAnnotations?.[position];
  const notedChapters = chapters.filter((c) => { const n = chapterCount(c.position); return !!n && n.notes + n.highlights > 0; });

  // L66: in library mode a change the reader makes is kept for their other devices too (debounced; sent at once
  // if the page is left first). Preview mode: this browser only.
  const changed = useRef(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<ReaderSettings | null>(null);
  useEffect(() => {
    if (!keptSettings || !changed.current) return;
    changed.current = false;
    pending.current = settings;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => { if (pending.current) void saveSettingsAction(pending.current); pending.current = null; }, 300);
  }, [settings, keptSettings]);
  useEffect(() => () => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    if (pending.current) void saveSettingsAction(pending.current);
  }, []);
  const updateSettings = (patch: Partial<ReaderSettings>) => {
    changed.current = true;
    setSettings((s) => {
      const next = parseSettings(JSON.stringify({ ...s, ...patch }));
      writeLocal(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // L59: Keep the screen on (Screen Wake Lock) while a chapter is open, taken again when the tab is shown.
  // The reader's own toggle says what happened; a saved choice taken on load stays quiet.
  const wakeSay = useRef(false);
  useEffect(() => {
    if (!settings.keepScreenOn) return;
    const say = wakeSay.current; wakeSay.current = false;
    const keeper = keepScreenOn(navigator as unknown as WakeNavigator, document, (r) => {
      if (r === "on") { if (say) setStatus(WAKE_MESSAGES.on); return; }
      if (say) { setStatus(WAKE_MESSAGES[r]); updateSettings({ keepScreenOn: false }); }
    });
    return () => { void keeper.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.keepScreenOn]);
  const toggleScreenOn = () => {
    if (!settings.keepScreenOn && !wakeLockSupported(navigator as unknown as WakeNavigator)) return setStatus(WAKE_MESSAGES.unsupported);
    wakeSay.current = !settings.keepScreenOn;
    if (settings.keepScreenOn) setStatus(WAKE_MESSAGES.off);
    updateSettings({ keepScreenOn: !settings.keepScreenOn });
  };

  // C190: library mode's live count for this book (the server's count, with this chapter as it stands now).
  const liveCount = (n: MarginNote[], h: Highlight[]) => bookAnnotations
    ? liveBookCount(bookAnnotations, { notes: data.notes.length, highlights: data.highlights.length }, { notes: n.length, highlights: h.length })
    : undefined;
  const persistPreview = (n: MarginNote[], h: Highlight[]) => {
    if (preview) writeLocal(annKey(slug, chapter.position), JSON.stringify({ notes: n, highlights: h }));
  };

  // Resume at the bookmark when it falls in this chapter (and C52: "Go to your bookmark" in Contents).
  const showBookmark = useCallback(() => {
    if (!data.bookmark || data.bookmark.position !== chapter.position) return;
    const idx = paragraphAtWord(paras, data.bookmark.wordsIntoChapter);
    const box = textRef.current;
    const target = box?.querySelector<HTMLElement>(`[data-para="${idx}"]`);
    if (!box || !target) return;
    if (settings.layout === "paged") {
      // Turn to the page holding the paragraph without scrolling the window sideways.
      const w = box.clientWidth;
      box.scrollLeft = Math.floor(target.offsetLeft / w) * w;
    } else {
      target.scrollIntoView({ block: "start" });
    }
  }, [data.bookmark, chapter.position, paras, settings.layout]);
  useEffect(() => { showBookmark(); }, [showBookmark]);

  // L27: jump to a paragraph found by "Find in this work" (here, or opened with ?para=N), and move focus to it.
  const showParagraph = useCallback((idx: number, focus = true) => {
    const box = textRef.current;
    const target = box?.querySelector<HTMLElement>(`[data-para="${idx}"]`);
    if (!box || !target) return;
    if (settings.layout === "paged") box.scrollLeft = Math.floor(target.offsetLeft / box.clientWidth) * box.clientWidth;
    else target.scrollIntoView({ block: "start" });
    if (!focus) return;  // L35: stepping keeps the cursor on Previous / Next
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }, [settings.layout]);
  // L30: the found words in that paragraph, marked for a moment (nothing saved; not a highlight)
  const [findMark, setFindMark] = useState<{ para: number; ranges: [number, number][] } | null>(null);
  const markFound = useCallback((idx: number, query: string) => {
    const want = findQuery(query), p = paras[idx];
    if (!want || !p) return;
    const ranges = findRanges(p.text, want).map(([a, z]) => [p.start + a, p.start + z] as [number, number]);
    if (ranges.length) setFindMark({ para: idx, ranges });
  }, [paras]);
  useEffect(() => {
    if (!findMark) return;
    const t = window.setTimeout(() => setFindMark(null), FIND_MARK_MS);
    return () => window.clearTimeout(t);
  }, [findMark]);
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("para");
    const idx = raw === null ? NaN : Number.parseInt(raw, 10);
    if (!(Number.isInteger(idx) && idx >= 0 && idx < paras.length)) return;
    showParagraph(idx);
    try {
      const h = JSON.parse(window.sessionStorage.getItem(FIND_MARK_KEY) ?? "null") as { slug?: string; position?: number; paragraph?: number; query?: string } | null;
      window.sessionStorage.removeItem(FIND_MARK_KEY);
      if (h && h.slug === slug && h.position === chapter.position && h.paragraph === idx && typeof h.query === "string") markFound(idx, h.query);
    } catch { /* nothing handed over */ }
  }, [showParagraph, paras.length, slug, chapter.position, markFound]);

  // L35: Previous / Next through the places a find found, across chapters (kept for this tab only, nothing saved)
  const router = useRouter();
  const [run, setRun] = useState<FindRun | null>(null);
  const readRun = useCallback((): FindRun | null => {
    try {
      const r = parseFindRun(window.sessionStorage.getItem(FIND_RUN_KEY), slug);
      if (r && r.hits[r.i][0] === chapter.position) return r;
      window.sessionStorage.removeItem(FIND_RUN_KEY);
    } catch { /* private mode */ }
    return null;
  }, [slug, chapter.position]);
  useEffect(() => { setRun(readRun()); }, [readRun]);
  const dropRun = () => { try { window.sessionStorage.removeItem(FIND_RUN_KEY); } catch { /* private mode */ } setRun(null); };
  const stepRun = (d: -1 | 1) => {
    if (!run) return;
    const next = stepFindRun(run, d);
    if (!next) return;
    const [position, paragraph] = next.hits[next.i];
    try {
      window.sessionStorage.setItem(FIND_RUN_KEY, JSON.stringify(next));
      if (position !== chapter.position) window.sessionStorage.setItem(FIND_MARK_KEY, JSON.stringify({ slug, position, paragraph, query: next.query }));
    } catch { /* private mode */ }
    if (position === chapter.position) { setRun(next); showParagraph(paragraph, false); markFound(paragraph, next.query); }
    else router.push(`${base}?ch=${position}&para=${paragraph}`);
  };

  /** First paragraph whose top edge is on screen (or page, when paged). */
  const currentParagraph = useCallback(() => {
    const box = textRef.current?.getBoundingClientRect();
    const els = Array.from(textRef.current?.querySelectorAll<HTMLElement>("[data-para]") ?? []);
    const hit = els.find((el) => {
      const r = el.getBoundingClientRect();
      return settings.layout === "paged" ? r.left >= (box?.left ?? 0) - 2 && r.right > 0 : r.bottom > 80;
    });
    return paras[Number(hit?.dataset.para ?? 0)] ?? paras[0];
  }, [paras, settings.layout]);

  // L60: line spacing; in the Paged layout the reader stays on the paragraph they were reading as the pages reflow.
  const changeLineSpacing = () => {
    const keep = settings.layout === "paged" ? currentParagraph().index : null;
    const next = nextLineSpacing(settings.lineSpacing);
    updateSettings({ lineSpacing: next });
    setStatus(`Line spacing: ${LINE_SPACING_NAME[next]}`);
    if (keep !== null) requestAnimationFrame(() => requestAnimationFrame(() => showParagraph(keep, false)));
  };

  // L64: "Reset reading settings": everything back to the defaults in one tap, with Undo for a few seconds.
  // The reader stays on the paragraph they were reading (the layout may change from Paged to Scroll).
  const [undoFrom, setUndoFrom] = useState<ReaderSettings | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);
  const applyKeeping = (next: ReaderSettings) => {
    const keep = currentParagraph()?.index ?? null;
    if (!next.ruler) setRulerAt(-1);
    updateSettings(next);
    if (keep !== null) requestAnimationFrame(() => requestAnimationFrame(() => showParagraph(keep, false)));
  };
  const resetSettings = () => {
    const plan = resetPlan(settings);
    setStatus(plan.message);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndoFrom(plan.undo);
    if (!plan.undo) return;
    applyKeeping(DEFAULT_SETTINGS);
    undoTimer.current = setTimeout(() => setUndoFrom(null), RESET_UNDO_MS);
  };
  const undoReset = () => {
    if (!undoFrom) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    applyKeeping(undoFrom);
    setUndoFrom(null);
    setStatus("Reading settings restored.");
    resetBtn.current?.focus();
  };

  // L65: text width on a wide screen; the reader stays on the paragraph they were reading as the text reflows.
  const changeTextWidth = () => {
    const keep = currentParagraph()?.index ?? null;
    const next = nextTextWidth(settings.textWidth);
    updateSettings({ textWidth: next });
    setStatus(`Text width: ${TEXT_WIDTH_NAME[next]}`);
    if (keep !== null) requestAnimationFrame(() => requestAnimationFrame(() => showParagraph(keep, false)));
  };

  // L61: Full screen (not kept; offered only where the browser can). In the Paged layout the reader stays on the
  // paragraph they were reading as the pages take the new height.
  const [canFull, setCanFull] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const fullKeep = useRef<number | null>(null);
  const fullBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setCanFull(canGoFullScreen(document));
    const onChange = () => {
      setIsFull(!!document.fullscreenElement);
      const keep = fullKeep.current; fullKeep.current = null;
      if (keep !== null) requestAnimationFrame(() => requestAnimationFrame(() => showParagraph(keep, false)));
      fullBtn.current?.focus();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [showParagraph]);
  const toggleFull = async () => {
    fullKeep.current = settings.layout === "paged" ? currentParagraph().index : null;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch { fullKeep.current = null; setStatus(FULL_SCREEN_REFUSED); }
  };

  const placeBookmark = async () => {
    const p = currentParagraph();
    if (!p) return;
    const ok = await bookmarkAction(slug, chapter.position, bookmarkOffset(chapters, chapter.position, p));
    setStatus(ok ? "Bookmark placed." : "Couldn't place the bookmark — is the loan still open?");
  };

  // Turn a DOM selection into chapter character offsets.
  useEffect(() => {
    const onSelect = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !textRef.current) return setSelection(null);
      const at = (node: Node | null, off: number) => {
        const el = (node?.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element | null))?.closest<HTMLElement>("[data-start]");
        return el && textRef.current?.contains(el) ? Number(el.dataset.start) + (node?.nodeType === Node.TEXT_NODE ? off : 0) : null;
      };
      const a = at(sel.anchorNode, sel.anchorOffset);
      const b = at(sel.focusNode, sel.focusOffset);
      setSelection(a === null || b === null ? null : normaliseSelection(chapter.body, a, b));
    };
    document.addEventListener("selectionchange", onSelect);
    return () => document.removeEventListener("selectionchange", onSelect);
  }, [chapter.body]);

  const highlight = async (colour: HighlightColour) => {
    if (!selection) return;
    const h = preview
      ? { id: crypto.randomUUID(), ...selection, colour }
      : await highlightAction(slug, chapter.position, selection.start, selection.end, colour);
    if (!h) return setStatus("Couldn't save that highlight.");
    const next = [...highlights, h];
    setHighlights(next);
    persistPreview(notes, next);
    window.getSelection()?.removeAllRanges();
    setSelection(null);
    // C188: say so, with the book's own highlight count (as C187 does for notes).
    const inBook = preview
      ? previewBookCount(slug, chapters.map((c) => c.position), readLocal).highlights
      : liveCount(notes, next)?.highlights;
    setStatus(highlightSavedStatus(inBook));
  };

  const removeHighlight = async (id: string) => {
    if (!preview && !(await removeAction("highlights", id))) return setStatus("Couldn't remove that highlight.");
    const next = highlights.filter((h) => h.id !== id);
    setHighlights(next);
    persistPreview(notes, next);
    // C191: say so, with what's left in the book.
    setStatus(removedStatus("highlight", preview ? previewBookCount(slug, chapters.map((c) => c.position), readLocal).highlights : liveCount(notes, next)?.highlights));
  };

  const startNote = () => {
    const at = selection?.start ?? currentParagraph()?.start ?? 0;
    const p = paras.find((x) => at >= x.start && at < x.end) ?? paras[0];
    setDrafting({ anchor: p?.start ?? 0, text: "" });
  };

  const saveNote = async () => {
    if (!drafting) return;
    const body = cleanNote(drafting.text);
    if (!body) return setStatus("A note needs a few words (up to 10 000 characters).");
    const n = preview
      ? { id: crypto.randomUUID(), anchor: drafting.anchor, body, createdAt: Date.now() }
      : await noteAction(slug, chapter.position, drafting.anchor, body);
    if (!n) return setStatus("Couldn't save that note.");
    const next = [...notes, n];
    setNotes(next);
    persistPreview(next, highlights);
    setDrafting(null);
    // C187: say so, with the book's own note count (this browser's in preview; the server's count plus this chapter's in library mode).
    const inBook = preview
      ? previewBookCount(slug, chapters.map((c) => c.position), readLocal).notes
      : liveCount(next, highlights)?.notes;
    setStatus(noteSavedStatus(inBook));
  };

  const removeNote = async (id: string) => {
    if (!preview && !(await removeAction("notes", id))) return setStatus("Couldn't remove that note.");
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    persistPreview(next, highlights);
    // C191: say so, with what's left in the book.
    setStatus(removedStatus("note", preview ? previewBookCount(slug, chapters.map((c) => c.position), readLocal).notes : liveCount(next, highlights)?.notes));
  };

  const turnPage = useCallback((dir: 1 | -1) => {
    const el = textRef.current;
    if (el && settings.layout === "paged") el.scrollBy({ left: dir * el.clientWidth, behavior: "smooth" });
  }, [settings.layout]);

  // L58: in the Paged layout, a tap on the text's right edge turns forward and on its left edge back (touch only)
  const tapStart = useRef<{ x: number; y: number } | null>(null);
  const onTapDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    tapStart.current = paged && e.isPrimary && e.pointerType !== "mouse" ? { x: e.clientX, y: e.clientY } : null;
  };
  const onTapUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = tapStart.current;
    tapStart.current = null;
    if (!start || !paged) return;
    const r = e.currentTarget.getBoundingClientRect();
    const dir = edgeTapDirection({
      pointerType: e.pointerType, x: e.clientX - r.left, width: r.width,
      moved: Math.hypot(e.clientX - start.x, e.clientY - start.y),
      onControl: !!(e.target as Element).closest?.(TAP_CONTROLS),
      hasSelection: String(window.getSelection() ?? "") !== "",
    });
    if (dir) { e.preventDefault(); turnPage(dir); }
  };

  // L62: the reading ruler — a faint band behind the line tapped or clicked; ↑/↓ move it (see the key handler).
  const rulerLines = useRef<RulerLine[]>([]);
  const [rulerAt, setRulerAt] = useState(-1);
  const [band, setBand] = useState<{ top: number; height: number; left: number; width: number; bg: string } | null>(null);
  const pageThemeRef = useRef<HTMLDivElement>(null);
  const measureRuler = useCallback(() => {
    const box = textRef.current;
    if (!box) return [];
    const b = box.getBoundingClientRect(), rects: { top: number; bottom: number; left: number; height: number }[] = [];
    box.querySelectorAll("[data-para] > p").forEach((p) => {
      const r = document.createRange(); r.selectNodeContents(p);
      for (const q of Array.from(r.getClientRects())) rects.push({ top: q.top - b.top, bottom: q.bottom - b.top, left: q.left - b.left + box.scrollLeft, height: q.height });
    });
    return (rulerLines.current = groupLines(rects, settings.layout === "paged" ? box.clientWidth : 0));
  }, [settings.layout]);
  const pageLeft = () => { const box = textRef.current; return box && settings.layout === "paged" ? Math.round(box.scrollLeft / box.clientWidth) * box.clientWidth : 0; };
  const drawRuler = useCallback((i: number) => {
    const box = textRef.current, line = rulerLines.current[i];
    if (!box || !line || !settings.ruler) { setBand(null); return; }
    const cs = getComputedStyle(pageThemeRef.current ?? box);
    const page = parseRgb(cs.backgroundColor), ink = parseRgb(cs.color), lamp = parseRgb("#f2c57c");
    const mix = page && ink && lamp ? rulerBand(page, ink, [lamp, ink]) : null;
    const pad = Math.max(2, (line.bottom - line.top) * 0.12);
    setBand(mix ? { top: line.top - pad, height: line.bottom - line.top + 2 * pad, left: line.left, width: settings.layout === "paged" ? box.clientWidth : box.scrollWidth, bg: `rgb(${mix.join(",")})` } : null);
  }, [settings.ruler, settings.layout]);
  useEffect(() => { drawRuler(rulerAt); }, [drawRuler, rulerAt, settings.theme]);
  useEffect(() => { setRulerAt(-1); }, [chapter.position]);
  // the text moved (size, spacing, layout, a turned phone): keep the band on the nearest line
  useEffect(() => {
    const refit = () => requestAnimationFrame(() => {
      const was = rulerLines.current[rulerAtRef.current];
      const lines = measureRuler();
      const i = nearestLine(lines, was);
      setRulerAt(i); drawRuler(i);
    });
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.fontSize, settings.lineSpacing, settings.layout, settings.textWidth, measureRuler]);
  const rulerAtRef = useRef(-1);
  rulerAtRef.current = rulerAt;
  const onRulerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!settings.ruler || drafting || (e.target as Element).closest?.(TAP_CONTROLS) || String(window.getSelection() ?? "") !== "") return;
    const box = e.currentTarget, r = box.getBoundingClientRect();
    const kind = (e.nativeEvent as PointerEvent).pointerType;
    if (paged && kind && kind !== "mouse") { const x = e.clientX - r.left, w = edgeWidth(r.width); if (x <= w || x >= r.width - w) return; }  // L58's edge taps turn the page
    const i = lineAt(measureRuler(), e.clientY - r.top, pageLeft());
    if (i >= 0) setRulerAt(i);
  };
  const stepRuler = (dir: 1 | -1) => {
    const lines = measureRuler();
    let i = rulerAt;
    if (i < 0 && settings.layout !== "paged") {  // from no line: the first line on screen
      const top = textRef.current?.getBoundingClientRect().top ?? 0;
      i = lines.findIndex((l) => l.top + top >= 0);
      if (i < 0) return;
    } else i = stepLine(lines, i, dir, pageLeft());
    if (i < 0) return;
    setRulerAt(i);
    if (settings.layout !== "paged") requestAnimationFrame(() => document.querySelector("[data-ruler]")?.scrollIntoView({ block: "nearest" }));
  };
  const toggleRuler = () => { const on = !settings.ruler; updateSettings({ ruler: on }); setStatus(on ? "Reading ruler on: tap or click a line, or use ↑ and ↓." : "Reading ruler off."); if (!on) setRulerAt(-1); };

  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsBtn = useRef<HTMLButtonElement>(null);
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsOpen;
  const contentsRef = useRef<HTMLDetailsElement>(null);
  // C210: open the Contents drawer from the page (the "elsewhere" line), moving focus to its toggle.
  // C214: remembers the button that opened it, so Escape hands focus back there.
  const contentsOpener = useRef<HTMLElement | null>(null);
  const openContents = (e?: { currentTarget: HTMLElement }) => {
    const d = contentsRef.current;
    if (!d) return;
    contentsOpener.current = e?.currentTarget ?? null;
    d.open = true;
    d.querySelector("summary")?.focus();
  };
  const helpRef = useRef<HTMLDialogElement>(null);
  const keyActions = useRef<(a: ReaderKeyAction) => void>(() => {});
  keyActions.current = (a) => {
    if (a === "prevPage") turnPage(-1);
    else if (a === "nextPage") turnPage(1);
    else if (a === "contents" && contentsRef.current) contentsRef.current.open = !contentsRef.current.open;
    else if (a === "find" && contentsRef.current) {
      // L33: "/" opens the contents with the cursor in "Find in this work".
      contentsRef.current.open = true;
      contentsOpener.current = contentsRef.current.querySelector("summary");
      const box = contentsRef.current.querySelector<HTMLInputElement>("#find-in-work");
      box?.focus();
      box?.select();
    }
    // L37: "[" and "]" step through the found places while the found-places bar shows
    else if (a === "prevFound" || a === "nextFound") { if (run) stepRun(a === "prevFound" ? -1 : 1); }
    else if (a === "layout") updateSettings({ layout: settings.layout === "paged" ? "scroll" : "paged" });
    else if (a === "larger" && settings.fontSize < FONT_MAX) updateSettings({ fontSize: settings.fontSize + 1 });
    else if (a === "smaller" && settings.fontSize > FONT_MIN) updateSettings({ fontSize: settings.fontSize - 1 });
    else if (a === "bookmark") void placeBookmark();
    else if (a === "note") startNote();
    else if (a === "help" && helpRef.current && !helpRef.current.open) helpRef.current.showModal();
    else if (a === "nextLine" || a === "prevLine") stepRuler(a === "nextLine" ? 1 : -1);
  };
  const rulerKeysOn = useRef(false);
  rulerKeysOn.current = settings.ruler;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // L63: Esc closes the phone's settings panel and hands focus back to its button
      if (e.key === "Escape" && settingsOpenRef.current && settingsBtn.current?.offsetParent) {
        setSettingsOpen(false); settingsBtn.current.focus(); return;
      }
      if (e.key === "Escape" && contentsRef.current?.open) {
        contentsRef.current.open = false;
        // C214: back to "see Contents" when that's what opened the drawer.
        const opener = contentsOpener.current;
        contentsOpener.current = null;
        if (opener?.isConnected) opener.focus();
        return;
      }
      if ((e.target as HTMLElement)?.closest("textarea, input, select, [contenteditable], dialog")) return;
      const onControl = !!(e.target as HTMLElement)?.closest?.("a, button, summary");
      const a = actionForKey(e, proof, rulerKeysOn.current && !onControl && !contentsRef.current?.open);
      if (!a) return;
      e.preventDefault();
      keyActions.current(a);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [proof]);

  const byPara = notesByParagraph(paras, notes);
  const idx = chapters.findIndex((c) => c.position === chapter.position);
  const prev = chapters[idx - 1];
  const next = chapters[idx + 1];
  const paged = settings.layout === "paged";
  const themeBtn = (t: ReaderSettings["theme"], label: string) => (
    <button type="button" onClick={() => updateSettings({ theme: t })} aria-pressed={settings.theme === t}
      className={`${btn} ${settings.theme === t ? "bg-lamplight text-ink" : "text-sandstone hover:text-lamplight"}`}>{label}</button>
  );

  return (
    <div ref={pageThemeRef} className={`min-h-dvh overflow-x-clip ${THEME_CLASSES[settings.theme]}`}>
      <header className="sticky top-0 z-20 border-b border-timber-dark/60 bg-stone-wall/95 px-3 py-2 text-paper backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <a href="#chapter-text" className="sr-only rounded bg-ink px-2 py-1 font-sans text-xs text-lamplight focus:not-sr-only">Skip to the text</a>
          <Link href={`/works/${slug}`} className="font-sans text-xs text-sandstone hover:text-lamplight">← {data.title}</Link>
          <details ref={contentsRef} onToggle={(e) => { if (!e.currentTarget.open) contentsOpener.current = null; }} className="font-sans text-xs">
            <summary className={`${btn} cursor-pointer list-none border border-sandstone/40 text-paper`}>Contents</summary>
            <nav aria-label="Contents" className="absolute inset-x-3 top-full z-30 mt-1 max-h-[60dvh] overflow-auto sm:inset-x-auto sm:w-80 rounded-sm border border-timber-dark bg-stone-wall p-2 shadow-lg">
              <FindInWork slug={slug} proof={proof} base={base} here={chapter.position}
                onHere={(idx, query) => { if (contentsRef.current) contentsRef.current.open = false; setRun(readRun()); showParagraph(idx); markFound(idx, query); }} />
              {/* C202: "· notes in 2 chapters" once own notes sit in more than one chapter (live, from the counts below). */}
              {!proof && <p className="mb-1 px-2 py-1 text-sandstone">{bookLeft > 0 ? `About ${formatDuration(bookLeft)} left in this book` : "You're at the end of this book"}{notesInChaptersLine(notedChapters.length)}</p>}
              {/* C112: the loan's due stamp, under the time left in the book. */}
              {!proof && data.dueAt > 0 && <p className="-mt-1 mb-1 px-2 pb-1 font-mono text-[0.7rem] uppercase tracking-wider text-sandstone">Due back {stampDate(data.dueAt)}</p>}
              {!proof && data.bookmark && (
                data.bookmark.position === chapter.position ? (
                  <button type="button" onClick={() => { if (contentsRef.current) contentsRef.current.open = false; showBookmark(); }}
                    className="mb-1 block w-full rounded border border-lamplight/40 px-2 py-1.5 text-left text-lamplight hover:bg-timber/40">
                    Go to your bookmark <span className="text-sandstone">· this chapter</span>
                  </button>
                ) : (
                  <Link href={base} className="mb-1 block rounded border border-lamplight/40 px-2 py-1.5 text-lamplight hover:bg-timber/40">
                    Go to your bookmark <span className="text-sandstone">· {chapters.find((c) => c.position === data.bookmark!.position)?.title ?? `chapter ${data.bookmark.position}`}</span>
                  </Link>
                )
              )}
              <ol>
                {chapters.map((c) => {
                  const here = c.position === chapter.position;
                  const marked = data.bookmark?.position === c.position;
                  return (
                    <li key={c.position}>
                      <Link href={`${base}?ch=${c.position}`} aria-current={here ? "page" : undefined}
                        className={`flex items-baseline justify-between gap-3 rounded px-2 py-1.5 ${here ? "bg-timber/60 text-lamplight" : "text-paper hover:text-lamplight"}`}>
                        <span>{c.title}{readPositions.includes(c.position) && <span className="ml-1.5 text-sandstone" title="Read through"><span aria-hidden="true">✓</span><span className="sr-only">, read</span></span>}{marked && <span className="ml-1.5 text-lamplight" title="Your bookmark">· bookmark</span>}{shortNotesLine(chapterCount(c.position)) && <span className="ml-1 text-sandstone">{shortNotesLine(chapterCount(c.position))}</span>}</span>
                        <span className="shrink-0 text-sandstone">{formatDuration(minutesFor(c.words, wpm))}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </nav>
          </details>
          {/* L63: on a phone the settings fold into one panel (one row of tools instead of four); wide screens show them all */}
          <button type="button" ref={settingsBtn} data-settings-toggle aria-expanded={settingsOpen} aria-controls="reading-settings"
            onClick={() => setSettingsOpen((o) => !o)} className={`${btn} border border-sandstone/40 sm:hidden ${settingsOpen ? "bg-lamplight text-ink" : "text-paper"}`}>Settings</button>
          <div id="reading-settings" role="group" aria-label="Reading settings" data-settings-panel
            className={`${settingsOpen ? "flex" : "hidden"} w-full flex-wrap items-center gap-x-3 gap-y-2 border-t border-timber-dark/60 pt-2 sm:contents`}>
            <div role="group" aria-label="Page colour" className="flex gap-0.5">{themeBtn("dark", "Dark")}{themeBtn("sepia", "Sepia")}{themeBtn("light", "Light")}</div>
            <button type="button" className={`${btn} border border-sandstone/40 text-paper`} aria-pressed={paged}
              onClick={() => updateSettings({ layout: paged ? "scroll" : "paged" })}>{paged ? "Paged" : "Scroll"}</button>
            <button type="button" data-screen-on className={`${btn} border border-sandstone/40 ${settings.keepScreenOn ? "bg-lamplight text-ink" : "text-paper"}`}
              aria-pressed={settings.keepScreenOn} onClick={toggleScreenOn}>{settings.keepScreenOn ? "Screen kept on" : "Keep screen on"}</button>
            {canFull && <button type="button" ref={fullBtn} data-full-screen className={`${btn} border border-sandstone/40 text-paper`}
              onClick={toggleFull}>{fullScreenLabel(isFull)}</button>}
            <button type="button" data-ruler-toggle aria-pressed={settings.ruler} className={`${btn} border border-sandstone/40 ${settings.ruler ? "bg-lamplight text-ink" : "text-paper"}`}
              onClick={toggleRuler}>{settings.ruler ? "Ruler on" : "Reading ruler"}</button>
            <button type="button" data-line-spacing className={`${btn} border border-sandstone/40 text-paper`}
              onClick={changeLineSpacing}>Lines: {LINE_SPACING_NAME[settings.lineSpacing]}</button>
            <button type="button" data-text-width className={`${btn} hidden border border-sandstone/40 text-paper sm:inline-block`}
              onClick={changeTextWidth}>Width: {TEXT_WIDTH_NAME[settings.textWidth]}</button>
            <div role="group" aria-label="Text size" className="flex items-center gap-0.5">
              <button type="button" className={`${btn} text-paper`} aria-label="Smaller text" disabled={settings.fontSize <= FONT_MIN}
                onClick={() => updateSettings({ fontSize: settings.fontSize - 1 })}>A−</button>
              <button type="button" className={`${btn} text-paper`} aria-label="Larger text" disabled={settings.fontSize >= FONT_MAX}
                onClick={() => updateSettings({ fontSize: settings.fontSize + 1 })}>A+</button>
            </div>
            <button type="button" ref={resetBtn} data-reset-settings className={`${btn} text-sandstone hover:text-lamplight`}
              onClick={resetSettings}>Reset reading settings</button>
            {undoFrom && <button type="button" data-undo-reset className={`${btn} border border-lamplight text-lamplight`}
              onClick={undoReset}>Undo<span className="sr-only"> the reset</span></button>}
          </div>
          {!proof && <button type="button" onClick={placeBookmark} className={`${btn} bg-timber text-paper hover:bg-timber-dark`}>Bookmark here</button>}
          {!proof && <button type="button" onClick={startNote} className={`${btn} border border-sandstone/40 text-paper`}>Note</button>}
          <button type="button" aria-haspopup="dialog" onClick={() => helpRef.current?.showModal()} className={`${btn} text-sandstone hover:text-lamplight`}>Keys <span aria-hidden="true">?</span></button>
        </div>
        <dialog ref={helpRef} aria-labelledby="keys-title" className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-sm border border-timber-dark bg-stone-wall p-5 font-sans text-sm text-paper shadow-xl backdrop:bg-ink/70">
          <h2 id="keys-title" className="font-serif text-lg text-lamplight">Keys in the reading room</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            {shortcutsFor(proof).map((s) => (
              <Fragment key={s.label}>
                <dt className="flex gap-1">{s.keys.map((k) => <kbd key={k} className="rounded-sm border border-sandstone/50 px-1.5 text-xs text-lamplight">{k}</kbd>)}</dt>
                <dd className="text-paper/90">{s.label}</dd>
              </Fragment>
            ))}
          </dl>
          <form method="dialog" className="mt-4 text-right"><button className="rounded-sm border border-lamplight/60 px-3 py-1 text-xs text-lamplight hover:bg-lamplight/10">Close</button></form>
        </dialog>
        <p role="status" aria-live="polite" className="mx-auto max-w-5xl font-sans text-[0.7rem] text-lamplight empty:hidden">{status}</p>
        {run && (
          <div role="group" aria-label="Found places" data-find-run className="mx-auto mt-1 flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1 font-sans text-xs text-sandstone">
            <span aria-live="polite" data-find-run-at>{findRunLabel(run, findRunChapter(run, chapters))}</span>
            <span className="flex gap-1">
              <button type="button" onClick={() => stepRun(-1)} disabled={run.i === 0} aria-keyshortcuts="[" className={`${btn} border border-sandstone/40 text-paper disabled:opacity-40`}>Previous</button>
              <button type="button" onClick={() => stepRun(1)} disabled={run.i >= run.hits.length - 1} aria-keyshortcuts="]" className={`${btn} border border-sandstone/40 text-paper disabled:opacity-40`}>Next</button>
              <button type="button" onClick={dropRun} className={`${btn} text-sandstone hover:text-lamplight`}>Close</button>
            </span>
          </div>
        )}
      </header>

      <main id="main" data-ring="" style={{ ["--ring" as string]: FOCUS_RING[settings.theme], maxWidth: `${TEXT_WIDTH_REM[settings.textWidth]}rem` }} className="mx-auto max-w-3xl px-5 pb-24 pt-8">
        {!proof && <DueWithinHour slug={slug} dueAt={data.dueAt} renewalsLeft={data.renewalsLeft} />}
        {/* C147: a fresh loan, not yet bookmarked — when it was taken out and when it's due. */}
        {!proof && <JustBorrowedLine borrowedAt={data.borrowedAt} dueAt={data.dueAt} hasBookmark={!!data.bookmark} />}
        <p className="font-sans text-xs uppercase tracking-[0.25em] opacity-80">by {data.author}</p>
        <h1 className="mt-1 text-2xl">{chapter.title}</h1>
        {/* C233: placeholder text says so above every chapter (reading room and proof copy alike). */}
        {data.isPlaceholder && <p data-placeholder-text className="mt-1 font-sans text-xs opacity-80">Placeholder text — the manuscript has not arrived yet.</p>}
        <p className="mt-1 font-sans text-xs opacity-80">
          {left > 0 ? `About ${formatDuration(left)} left in this chapter` : "End of the chapter"} · at {wpm} wpm
        </p>
        {!proof && <ChapterProgress wordsBehind={behind} chapterWords={chapterWords} />}
        {outsideCanonNote(data.canonStatus) && <p className="mt-2 font-sans text-xs font-semibold">{outsideCanonNote(data.canonStatus)}</p>}
        {proof && <p className="mt-2 rounded-sm border border-current/40 px-2 py-1 font-sans text-[0.7rem]">Proof copy — only the Keeper sees this. No loan, bookmark, notes or reading time are recorded.</p>}
        {preview && !proof && <p className="mt-2 font-sans text-[0.7rem] opacity-80">Notes and highlights are kept in this browser until the library is connected.</p>}
        {/* C207: none of the reader's notes here, but some in other chapters (live, from the Contents counts). */}
        {!proof && (() => {
          const line = elsewhereLine(chapterCount(chapter.position), chapters.filter((c) => c.position !== chapter.position).map((c) => chapterCount(c.position)));
          // C210: "· see Contents" opens the drawer, where the noted chapters are counted.
          return line ? (
            <p data-notes-elsewhere="" className="mt-2 font-sans text-[0.7rem] opacity-80">
              {line} · <button type="button" aria-label="open Contents to find your notes" onClick={openContents} className="underline underline-offset-2">see Contents</button>
            </p>
          ) : null;
        })()}

        <div
          ref={textRef}
          id="chapter-text"
          tabIndex={0}
          aria-label="Chapter text"
          onPointerDown={onTapDown}
          onPointerUp={onTapUp}
          onPointerCancel={() => { tapStart.current = null; }}
          onClick={onRulerClick}
          style={{
            fontSize: settings.fontSize,
            lineHeight: LINE_HEIGHT[settings.lineSpacing],
            ...(paged ? { columnWidth: "100vw", columnGap: 0, height: "calc(100dvh - 12rem)", overflow: "hidden" } : {}),
          }}
          className={`relative isolate mt-6 scroll-mt-32 ${paged ? "[column-fill:auto]" : ""}`}
        >
          {band && <div aria-hidden="true" data-ruler className="pointer-events-none absolute -z-10"
            style={{ top: band.top, height: band.height, left: band.left, width: band.width, background: band.bg }} />}
          {paras.map((p) => (
            <div key={p.index} data-para={p.index} className="mb-5 scroll-mt-32 pr-1 sm:relative">
              <p>
                {segmentParagraph(p, highlights).map((s) =>
                  s.highlight ? (
                    <mark key={s.start} data-start={s.start} className={`rounded-sm text-inherit ${HIGHLIGHT_CLASSES[s.highlight.colour]}`}>
                      {s.text}
                      <button type="button" onClick={() => removeHighlight(s.highlight!.id)} className="sr-only focus:not-sr-only focus:ml-1 focus:font-sans focus:text-xs">
                        Remove highlight
                      </button>
                    </mark>
                  ) : (
                    findMark?.para === p.index
                      ? splitAtRanges(s.text, s.start, findMark.ranges).map((f) => f.found
                        ? <mark key={f.start} data-start={f.start} data-find-mark className="rounded-sm bg-lamplight/40 text-inherit outline outline-1 outline-lamplight">{f.text}</mark>
                        : <span key={f.start} data-start={f.start}>{f.text}</span>)
                      : <span key={s.start} data-start={s.start}>{s.text}</span>
                  ),
                )}
              </p>
              {(byPara.get(p.index) ?? []).map((n) => (
                <aside key={n.id} aria-label="Margin note"
                  className="mt-2 border-l-2 border-ochre/70 pl-3 font-sans text-sm italic opacity-90 lg:absolute lg:left-full lg:top-0 lg:ml-6 lg:mt-0 lg:w-56">
                  <p className="whitespace-pre-wrap">{n.body}</p>
                  <button type="button" onClick={() => removeNote(n.id)} className="mt-1 text-[0.7rem] not-italic underline">Remove note</button>
                </aside>
              ))}
              {drafting?.anchor === p.start && (
                <div className="mt-2 flex flex-col gap-2 font-sans text-sm">
                  <label htmlFor="note-draft" className="text-xs uppercase tracking-wider opacity-80">Note in the margin</label>
                  <textarea id="note-draft" autoFocus rows={3} maxLength={10_000} value={drafting.text}
                    onChange={(e) => setDrafting({ ...drafting, text: e.target.value })}
                    className="rounded border border-sandstone/50 bg-transparent p-2" />
                  <div className="flex gap-2">
                    <button type="button" onClick={saveNote} className="rounded bg-lamplight px-3 py-1 text-ink">Save note</button>
                    <button type="button" onClick={() => setDrafting(null)} className="rounded px-3 py-1 underline">Cancel</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {paged && (
          <div className="mt-4 flex justify-between font-sans text-sm">
            <button type="button" onClick={() => turnPage(-1)} className="underline-offset-4 hover:underline">← Previous page</button>
            <button type="button" onClick={() => turnPage(1)} className="underline-offset-4 hover:underline">Next page →</button>
          </div>
        )}

        <EndOfChapter slug={slug} title={data.title} chapters={chapters} position={chapter.position} wpm={wpm} base={base} proof={proof} loanId={data.loanId} noRenewals={data.renewalsLeft === 0} finishedAt={finishedAt} firstRead={firstRead} readMs={readMs} annotations={proof ? undefined : sumCounts(chapters.map((c) => chapterCount(c.position)))} />

        <div className="mt-10 rounded-sm bg-stone-wall text-paper">
          <AskLibrarian
            title={data.title}
            // C183: own notes in this book — this browser's (preview), or the server's count with this chapter's live changes (library); none in the proof copy.
            annotations={proof ? undefined : preview ? { slug, positions: chapters.map((c) => c.position) }
              : bookAnnotations ? () => liveCount(notes, highlights) : undefined}
            // C199: which chapters hold own notes — the Contents drawer's counts, this chapter live.
            notesWhere={proof ? undefined : () => notedChapters.map((c) => c.title)}
            facts={librarianFacts({ chapters, bookmarkOffset: wordsBeforeChapter(chapters, chapter.position) + behind, wpm, usualMinutesPerDay: minutesPerDay, ...(proof ? {} : { readMs: readMs ?? 0, loan: roomLoan(data) }) })}
          />
        </div>

        <nav aria-label="Chapters" className="mt-10 flex justify-between gap-4 border-t border-current/20 pt-4 font-sans text-sm">
          {prev ? <Link href={`${base}?ch=${prev.position}`}>← {prev.title}</Link> : <span />}
          {next ? <Link href={`${base}?ch=${next.position}`}>{next.title} →</Link> : <Link href={`/works/${slug}`}>Back to the desk</Link>}
        </nav>
      </main>

      {selection && !proof && (
        <div role="toolbar" aria-label="Selection" className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit items-center gap-2 rounded-full border border-timber-dark bg-stone-wall px-3 py-2 font-sans text-xs text-paper shadow-lg">
          <span className="opacity-80">Highlight</span>
          {HIGHLIGHT_COLOURS.map((c) => (
            <button key={c} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => highlight(c)} aria-label={`Highlight in ${c}`}
              className={`h-6 w-6 rounded-full border border-paper/40 ${HIGHLIGHT_CLASSES[c]}`} />
          ))}
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={startNote} className="ml-1 underline">Add note</button>
        </div>
      )}
    </div>
  );
}
