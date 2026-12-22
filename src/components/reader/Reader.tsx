"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Chapter } from "@/lib/manuscripts/types";
import type { Highlight, HighlightColor } from "@/lib/store/types";
import { activeLoanFor, canRenew, loanStatus, type Loan } from "@/lib/checkout/loans";
import { renew, newId } from "@/lib/store/actions";
import { absoluteWord, chapterRemainingWords, formatMinutes, minutesFor, percentRead } from "@/lib/reading-time/engine";
import { useLibrary } from "@/components/LibraryProvider";
import { useLoans } from "@/lib/hooks/useLoans";
import { useReadingProfile } from "@/lib/hooks/useReadingProfile";
import { CheckoutPanel } from "@/components/checkout/CheckoutPanel";
import { DueSlip } from "@/components/checkout/DueSlip";
import { AskLibrarian } from "@/components/reading-time/AskLibrarian";
import { ChapterText } from "./ChapterText";
import { DEFAULT_PREFS, loadPrefs, savePrefs, THEMES, type ReaderPrefs } from "./prefs";
import { firstVisibleWordScroll, firstWordOnPage, selectionWordRange, spanForWord } from "./position";
import { useSessionTracker } from "./useSessionTracker";
import { NotesPanel } from "./NotesPanel";

export interface ReaderProps {
  workSlug: string;
  title: string;
  manuscriptKey: string;
  editionLabel: string;
  /** Null when the server withheld the text (no active loan yet). */
  chapters: Chapter[] | null;
  chapterStats: { index: number; title: string; wordCount: number }[];
  otherEdition?: { href: string; label: string };
}

const TOOLBAR_PX = 64;
const GAP = 48;

export function Reader(props: ReaderProps) {
  const router = useRouter();
  const { loans } = useLoans();
  const now = new Date();
  const onLoan = loans ? Boolean(activeLoanFor(loans, props.workSlug, now)) : false;
  // Text withheld by the server but the reader now holds a loan → fetch it.
  useEffect(() => {
    if (onLoan && !props.chapters) router.refresh();
  }, [onLoan, props.chapters, router]);
  if (!props.chapters) {
    if (!loans || onLoan) return <p className="px-4 py-20 text-center font-display italic text-parchment-dim">Opening the book…</p>;
    return <ShelfLock workSlug={props.workSlug} title={props.title} loans={loans} now={now} />;
  }
  return <OpenBook {...props} chapters={props.chapters} />;
}

function ShelfLock({ workSlug, title, loans, now }: { workSlug: string; title: string; loans: Loan[]; now: Date }) {
  const lastLoan = loans.filter((l) => l.workSlug === workSlug).sort((a, b) => b.borrowedAt.localeCompare(a.borrowedAt))[0];
  const returned = lastLoan && loanStatus(lastLoan, now) === "returned";
  return (
    <div className="mx-auto max-w-xl px-4 py-12" data-testid="reader-locked">
      <h1 className="font-display text-3xl text-lamp-soft">{returned ? "Returned to the shelf" : "This book is on the shelf"}</h1>
      <p className="mb-6 font-display text-lg italic text-parchment-dim">
        {returned ? `Your loan of ${title} has ended. Your bookmark and notes are kept — borrow it again to carry on.` : `Borrow ${title} to open it.`}
      </p>
      {lastLoan && returned && <div className="mb-6"><DueSlip loan={lastLoan} title={title} now={now} /></div>}
      <CheckoutPanel workSlug={workSlug} title={title} readHref={typeof window !== "undefined" ? window.location.pathname + window.location.search : `/read/${workSlug}`} />
      <p className="mt-6"><Link href={`/works/${workSlug}`} className="font-display text-lamp-soft underline underline-offset-4">Back to the book&apos;s page</Link></p>
    </div>
  );
}

function OpenBook(p: ReaderProps & { chapters: Chapter[] }) {
  const { store, member } = useLibrary();
  const { loans, now, refresh: refreshLoans } = useLoans();
  const profile = useReadingProfile();
  const stats = useMemo(() => p.chapters.map(({ index, title, wordCount }) => ({ index, title, wordCount })), [p.chapters]);

  const [prefs, setPrefs] = useState<ReaderPrefs>(DEFAULT_PREFS);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [wordOffset, setWordOffset] = useState(0);
  const [restored, setRestored] = useState(false);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [stride, setStride] = useState(0);
  const [panel, setPanel] = useState<null | "ask" | "notes" | "contents">(null);
  const [sel, setSel] = useState<null | { start: number; end: number; text: string; x: number; y: number }>(null);
  const [noteDraft, setNoteDraft] = useState<{ start: number; end: number; text: string; color: HighlightColor; note: string; id?: string } | null>(null);

  const textRef = useRef<HTMLDivElement>(null);
  const pageViewRef = useRef<HTMLDivElement>(null);
  const pendingJump = useRef<number | null>(null);

  const loan: Loan | null = loans ? activeLoanFor(loans, p.workSlug, now) : null;
  const onLoan = Boolean(loan);
  const chapter = p.chapters.find((c) => c.index === chapterIndex) ?? p.chapters[0];
  const chapterHls = useMemo(() => highlights.filter((h) => h.chapterIndex === chapter.index), [highlights, chapter.index]);

  const { report } = useSessionTracker({ store, manuscriptKey: p.manuscriptKey, workSlug: p.workSlug, enabled: onLoan && restored });

  // load prefs, bookmark, highlights
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefs(loadPrefs());
    let live = true;
    (async () => {
      const [b, hls] = await Promise.all([store.getBookmark(p.manuscriptKey), store.listHighlights(p.manuscriptKey)]);
      if (!live) return;
      if (b && p.chapters.some((c) => c.index === b.chapterIndex)) {
        setChapterIndex(b.chapterIndex);
        setWordOffset(b.wordOffset);
        pendingJump.current = b.wordOffset;
      } else {
        setChapterIndex(p.chapters[0]?.index ?? 0);
        pendingJump.current = 0;
      }
      setHighlights(hls);
      setRestored(true);
    })().catch(() => setRestored(true));
    return () => {
      live = false;
    };
  }, [store, p.manuscriptKey, p.chapters]);

  const updatePrefs = (u: Partial<ReaderPrefs>) => {
    setPrefs((cur) => {
      const n = { ...cur, ...u };
      savePrefs(n);
      return n;
    });
    pendingJump.current = wordOffset;
  };

  // save bookmark: debounced while reading; flushed when the page is hidden or the reader closes
  const dirty = useRef<null | { chapterIndex: number; wordOffset: number }>(null);
  const flushBookmark = useCallback(() => {
    const d = dirty.current;
    if (!d) return;
    dirty.current = null;
    store.saveBookmark({ manuscriptKey: p.manuscriptKey, workSlug: p.workSlug, ...d, updatedAt: new Date().toISOString() }).catch(() => {});
  }, [store, p.manuscriptKey, p.workSlug]);
  useEffect(() => {
    if (!restored || !onLoan) return;
    dirty.current = { chapterIndex, wordOffset };
    const t = setTimeout(flushBookmark, 400);
    return () => clearTimeout(t);
  }, [restored, onLoan, chapterIndex, wordOffset, flushBookmark]);
  useEffect(() => {
    const onHide = () => flushBookmark();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      flushBookmark();
    };
  }, [flushBookmark]);

  const setPosition = useCallback(
    (w: number) => {
      setWordOffset(w);
      report(absoluteWord(stats, { chapterIndex, wordOffset: w }));
    },
    [report, stats, chapterIndex],
  );

  // paged mode: keep column geometry in sync with the viewport (guarded to avoid loops)
  useLayoutEffect(() => {
    if (prefs.mode !== "paged") return;
    const view = pageViewRef.current;
    const text = textRef.current;
    if (!view || !text) return;
    const s = view.clientWidth + GAP;
    if (s !== stride) {
      setStride(s);
      return;
    }
    const n = Math.max(1, Math.ceil((text.scrollWidth + GAP) / s));
    if (n !== pages) setPages(n);
  }, [prefs.mode, prefs.fontScale, chapterIndex, restored, onLoan, stride, pages]);

  // restore / jump to pending word after render
  useLayoutEffect(() => {
    if (!restored || !onLoan || pendingJump.current === null || !textRef.current) return;
    if (prefs.mode === "paged" && (!pageViewRef.current || stride !== pageViewRef.current.clientWidth + GAP)) return; // wait for geometry
    const target = pendingJump.current;
    pendingJump.current = null;
    if (prefs.mode === "paged") {
      const span = spanForWord(textRef.current, target);
      setPage(span ? Math.floor(span.offsetLeft / stride) : 0);
    } else {
      const span = target > 0 ? spanForWord(textRef.current, target) : null;
      window.scrollTo({ top: span ? span.getBoundingClientRect().top + window.scrollY - TOOLBAR_PX - 24 : 0 });
    }
    report(absoluteWord(stats, { chapterIndex, wordOffset: target }));
  }, [restored, onLoan, prefs, stride, chapterIndex, wordOffset, report, stats]);

  // scroll mode: track position
  useEffect(() => {
    if (prefs.mode !== "scroll" || !onLoan) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (textRef.current) setPosition(firstVisibleWordScroll(textRef.current, TOOLBAR_PX + 8));
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [prefs.mode, onLoan, setPosition]);

  // paged mode: on resize, re-anchor to the current word
  useEffect(() => {
    if (prefs.mode !== "paged") return;
    const onResize = () => {
      pendingJump.current = wordOffset;
      setStride(0);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [prefs.mode, wordOffset]);

  const goChapter = useCallback(
    (idx: number, at: "start" | "end" = "start") => {
      const c = p.chapters.find((x) => x.index === idx);
      if (!c) return;
      setChapterIndex(idx);
      const w = at === "end" ? Math.max(0, c.wordCount - 1) : 0;
      setWordOffset(w);
      pendingJump.current = w;
      setPanel(null);
    },
    [p.chapters],
  );

  const turn = useCallback(
    (dir: 1 | -1) => {
      if (prefs.mode !== "paged") return;
      const next = page + dir;
      const ci = p.chapters.findIndex((c) => c.index === chapter.index);
      if (next < 0) {
        if (ci > 0) goChapter(p.chapters[ci - 1].index, "end");
        return;
      }
      if (next >= pages) {
        if (ci < p.chapters.length - 1) goChapter(p.chapters[ci + 1].index);
        return;
      }
      setPage(next);
      if (textRef.current) setPosition(firstWordOnPage(textRef.current, next, stride));
    },
    [prefs.mode, page, pages, stride, chapter.index, p.chapters, goChapter, setPosition],
  );

  // keyboard paging
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (prefs.mode === "paged" && (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ")) {
        e.preventDefault();
        turn(1);
      } else if (prefs.mode === "paged" && (e.key === "ArrowLeft" || e.key === "PageUp")) {
        e.preventDefault();
        turn(-1);
      } else if (e.key === "Escape") {
        setPanel(null);
        setSel(null);
        setNoteDraft(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prefs.mode, turn]);

  // selection → highlight popover
  const onSelect = () => {
    if (!textRef.current) return;
    const r = selectionWordRange(textRef.current);
    setSel(r ? { start: r.start, end: r.end, text: r.text, x: r.rect.left + r.rect.width / 2, y: r.rect.top } : null);
  };

  const saveHighlight = async (d: { start: number; end: number; text: string; color: HighlightColor; note: string | null; id?: string }) => {
    const h: Highlight = {
      id: d.id ?? newId(),
      manuscriptKey: p.manuscriptKey,
      workSlug: p.workSlug,
      chapterIndex: chapter.index,
      startWord: d.start,
      endWord: d.end,
      text: d.text,
      note: d.note?.trim() ? d.note.trim() : null,
      color: d.color,
      createdAt: highlights.find((x) => x.id === d.id)?.createdAt ?? new Date().toISOString(),
    };
    await store.saveHighlight(h);
    setHighlights((cur) => [...cur.filter((x) => x.id !== h.id), h]);
    setSel(null);
    setNoteDraft(null);
    window.getSelection()?.removeAllRanges();
  };
  const removeHighlight = async (id: string) => {
    await store.deleteHighlight(id);
    setHighlights((cur) => cur.filter((x) => x.id !== id));
    setNoteDraft(null);
  };

  const onTextClick = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-hl]");
    if (!el || !window.getSelection()?.isCollapsed) return;
    const h = highlights.find((x) => x.id === el.dataset.hl);
    if (h) setNoteDraft({ id: h.id, start: h.startWord, end: h.endWord, text: h.text, color: h.color, note: h.note ?? "" });
  };

  const theme = THEMES[prefs.theme];
  const position = { chapterIndex: chapter.index, wordOffset };
  const chLeft = chapterRemainingWords(stats, position);
  const pct = percentRead(stats, position);
  const ci = p.chapters.findIndex((c) => c.index === chapter.index);
  const status = loan ? loanStatus(loan, now) : null;
  const renewal = loan ? canRenew(loan, member.role, now) : null;

  const cssVars = {
    "--r-bg": theme.bg,
    "--r-fg": theme.fg,
    "--r-dim": theme.dim,
    "--r-rule": theme.rule,
    "--hl-ochre": theme.mark,
    "--hl-clay": "rgb(176 88 58 / .3)",
    "--hl-sky": "rgb(127 157 179 / .35)",
    "--r-scale": prefs.fontScale,
  } as React.CSSProperties;

  // ── gate: not on loan ──
  if (loans && !onLoan) return <ShelfLock workSlug={p.workSlug} title={p.title} loans={loans} now={now} />;

  return (
    <div style={cssVars} className="reader min-h-dvh" data-theme={prefs.theme} data-mode={prefs.mode}>
      {/* toolbar */}
      <div className="sticky top-0 z-30 border-b border-[var(--r-rule)] bg-[var(--r-bg)]/95 text-[var(--r-fg)] backdrop-blur" style={{ minHeight: TOOLBAR_PX }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
          <Link href={`/works/${p.workSlug}`} className="font-display text-sm underline-offset-4 hover:underline"><span aria-hidden="true">←</span><span className="sr-only">Back to the book&apos;s page</span></Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-semibold leading-tight">{p.title}</p>
            <p className="truncate font-display text-xs italic text-[var(--r-dim)]">Itumeleng Ntseng · {p.editionLabel}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1 font-mono text-xs" role="toolbar" aria-label="Reader settings">
            <button onClick={() => setPanel(panel === "contents" ? null : "contents")} aria-expanded={panel === "contents"} className="rbtn">Contents</button>
            <button onClick={() => updatePrefs({ mode: prefs.mode === "scroll" ? "paged" : "scroll" })} className="rbtn" aria-label={`Switch to ${prefs.mode === "scroll" ? "paged" : "scroll"} mode`}>
              {prefs.mode === "scroll" ? "Paged" : "Scroll"}
            </button>
            <div role="radiogroup" aria-label="Theme" className="flex">
              {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((t) => (
                <button key={t} role="radio" aria-checked={prefs.theme === t} aria-label={THEMES[t].label} onClick={() => updatePrefs({ theme: t })} className="mx-0.5 h-6 w-6 rounded-full border-2" style={{ background: THEMES[t].bg, borderColor: prefs.theme === t ? "var(--ochre)" : THEMES[t].rule }} />
              ))}
            </div>
            <button onClick={() => updatePrefs({ fontScale: Math.max(0.8, +(prefs.fontScale - 0.1).toFixed(1)) })} className="rbtn"><span aria-hidden="true">A−</span><span className="sr-only">Smaller text</span></button>
            <button onClick={() => updatePrefs({ fontScale: Math.min(1.6, +(prefs.fontScale + 0.1).toFixed(1)) })} className="rbtn"><span aria-hidden="true">A+</span><span className="sr-only">Larger text</span></button>
            <button onClick={() => setPanel(panel === "notes" ? null : "notes")} aria-expanded={panel === "notes"} className="rbtn">Notes{highlights.length ? ` (${highlights.length})` : ""}</button>
            <button onClick={() => setPanel(panel === "ask" ? null : "ask")} aria-expanded={panel === "ask"} className="rbtn">Ask</button>
          </div>
        </div>
        {status === "due-soon" && loan && (
          <div className="flex flex-wrap items-center justify-center gap-3 bg-[var(--ochre)]/25 px-3 py-1 font-mono text-xs" role="status">
            Due back soon ({new Date(loan.dueAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}).
            {renewal?.ok && (
              <button className="underline underline-offset-2" onClick={() => renew(store, p.workSlug, member.role).then(refreshLoans)}>Renew</button>
            )}
          </div>
        )}
      </div>

      {/* panels */}
      {panel && (
        <div className="fixed inset-x-0 top-[64px] z-40 mx-auto max-w-2xl px-3" role="dialog" aria-label={panel === "ask" ? "Ask the librarian" : panel === "notes" ? "Notes" : "Contents"}>
          <div className="max-h-[70dvh] overflow-auto rounded-sm bg-stone-900 p-3 text-parchment shadow-2xl ring-1 ring-timber-700">
            <div className="mb-2 flex justify-end"><button onClick={() => setPanel(null)} className="font-mono text-xs text-parchment-dim hover:text-lamp-soft">Close ✕</button></div>
            {panel === "ask" && <AskLibrarian chapters={stats} position={position} wpm={profile.speed.wpm} typicalMinutesPerDay={profile.typicalMinutesPerDay} title={p.title} />}
            {panel === "notes" && <NotesPanel highlights={highlights} chapters={stats} onJump={(h) => { setChapterIndex(h.chapterIndex); setWordOffset(h.startWord); pendingJump.current = h.startWord; setPanel(null); }} />}
            {panel === "contents" && (
              <div>
                {p.otherEdition && <p className="mb-2 font-mono text-xs"><a href={p.otherEdition.href} className="text-lamp-soft underline">Switch to {p.otherEdition.label}</a></p>}
                <ol className="divide-y divide-timber-700/40">
                  {p.chapters.map((c) => (
                    <li key={c.index}>
                      <button onClick={() => goChapter(c.index)} aria-current={c.index === chapter.index ? "true" : undefined} className={`flex w-full justify-between py-1.5 text-left font-serif text-sm ${c.index === chapter.index ? "text-lamp-soft" : ""}`}>
                        <span>{c.title}</span>
                        <span className="font-mono text-xs text-parchment-dim">{formatMinutes(minutesFor(c.wordCount, profile.speed.wpm))}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {/* text */}
      <div className="bg-[var(--r-bg)] text-[var(--r-fg)]">
        {!loans || !restored ? (
          <p className="px-4 py-20 text-center font-display italic text-[var(--r-dim)]">Opening the book…</p>
        ) : prefs.mode === "scroll" ? (
          <div className="mx-auto grid max-w-5xl gap-6 px-5 pb-24 pt-8 lg:grid-cols-[1fr_14rem]">
            <div ref={textRef} onMouseUp={onSelect} onKeyUp={onSelect} onTouchEnd={() => setTimeout(onSelect, 50)} onClick={onTextClick} className="mx-auto w-full max-w-[38rem]" data-testid="reader-text">
              <ChapterText chapter={chapter} highlights={chapterHls} />
            </div>
            <MarginRail highlights={chapterHls} root={textRef} onOpen={(h) => setNoteDraft({ id: h.id, start: h.startWord, end: h.endWord, text: h.text, color: h.color, note: h.note ?? "" })} />
          </div>
        ) : (
          <div className="mx-auto max-w-[44rem] px-5 pt-6">
            <div
              ref={pageViewRef}
              className="relative overflow-hidden"
              style={{ height: "calc(100dvh - 64px - 88px)" }}
              onPointerDown={(e) => ((e.currentTarget as HTMLElement).dataset.x = String(e.clientX))}
              onPointerUp={(e) => {
                const dx = e.clientX - Number((e.currentTarget as HTMLElement).dataset.x ?? e.clientX);
                if (Math.abs(dx) > 60 && window.getSelection()?.isCollapsed) turn(dx < 0 ? 1 : -1);
              }}
            >
              <div
                ref={textRef}
                onMouseUp={onSelect}
                onClick={onTextClick}
                data-testid="reader-text"
                className="relative h-full transition-transform duration-300"
                style={{ columnWidth: stride ? stride - GAP : "40rem", columnGap: GAP, columnFill: "auto", transform: `translateX(${-page * stride}px)` }}
              >
                <ChapterText chapter={chapter} highlights={chapterHls} />
              </div>
            </div>
            <div className="flex items-center justify-between py-3 font-mono text-xs text-[var(--r-dim)]">
              <button onClick={() => turn(-1)} className="rbtn"><span aria-hidden="true">‹ Prev</span><span className="sr-only">Previous page</span></button>
              <span data-testid="page-indicator">Page {page + 1} of {pages}</span>
              <button onClick={() => turn(1)} className="rbtn"><span aria-hidden="true">Next ›</span><span className="sr-only">Next page</span></button>
            </div>
          </div>
        )}
      </div>

      {/* selection popover */}
      {sel && !noteDraft && (
        <div className="fixed z-50 -translate-x-1/2 -translate-y-full rounded-sm bg-stone-900 p-1.5 shadow-xl ring-1 ring-timber-700" style={{ left: Math.min(Math.max(sel.x, 110), (typeof window !== "undefined" ? window.innerWidth : 400) - 110), top: Math.max(sel.y - 8, 72) }} role="toolbar" aria-label="Highlight">
          {(["ochre", "clay", "sky"] as HighlightColor[]).map((c) => (
            <button key={c} onClick={() => saveHighlight({ ...sel, color: c, note: null })} className="mx-0.5 h-7 w-7 rounded-full" style={{ background: c === "ochre" ? "var(--ochre)" : c === "clay" ? "var(--clay)" : "var(--sky)" }} aria-label={`Highlight ${c}`} />
          ))}
          <button onClick={() => setNoteDraft({ ...sel, color: "ochre", note: "" })} className="ml-1 rounded-sm px-2 py-1 font-display text-sm text-parchment hover:text-lamp-soft">Add note</button>
        </div>
      )}

      {/* note editor */}
      {noteDraft && (
        <div className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-xl p-3" role="dialog" aria-label="Note editor">
          <form
            className="rounded-sm bg-parchment p-4 text-ink shadow-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              saveHighlight(noteDraft);
            }}
          >
            <p className="mb-1 line-clamp-2 font-serif text-sm italic text-ink/75">“{noteDraft.text}”</p>
            <label htmlFor="note" className="font-mono text-[11px] uppercase tracking-widest text-ink/70">Margin note</label>
            <textarea id="note" autoFocus value={noteDraft.note} onChange={(e) => setNoteDraft({ ...noteDraft, note: e.target.value })} rows={3} className="mt-1 w-full rounded-sm border border-ink/20 bg-white/60 p-2 font-serif text-base" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button className="rounded-sm bg-ink px-3 py-1.5 font-display text-parchment">Save</button>
              <button type="button" onClick={() => setNoteDraft(null)} className="px-2 py-1.5 font-display">Cancel</button>
              {noteDraft.id && <button type="button" onClick={() => removeHighlight(noteDraft.id!)} className="ml-auto px-2 py-1.5 font-display text-[#8a2f17]">Remove highlight</button>}
            </div>
          </form>
        </div>
      )}

      {/* footer */}
      <footer className="sticky bottom-0 z-20 border-t border-[var(--r-rule)] bg-[var(--r-bg)]/95 text-[var(--r-fg)] backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2 font-mono text-[11px] text-[var(--r-dim)]">
          <button disabled={ci <= 0} onClick={() => goChapter(p.chapters[ci - 1].index)} className="rbtn disabled:opacity-40"><span aria-hidden="true">‹ Ch.</span><span className="sr-only">Previous chapter</span></button>
          <div className="flex-1">
            <div className="h-1 overflow-hidden rounded-full bg-[var(--r-rule)]" role="progressbar" aria-label="Read so far" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-[var(--ochre)]" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 flex justify-between gap-2">
              <span data-testid="chapter-left">{chapter.title} · {formatMinutes(minutesFor(chLeft, profile.speed.wpm))} left in chapter</span>
              <span>{pct}%</span>
            </p>
          </div>
          <button disabled={ci >= p.chapters.length - 1} onClick={() => goChapter(p.chapters[ci + 1].index)} className="rbtn disabled:opacity-40"><span aria-hidden="true">Ch. ›</span><span className="sr-only">Next chapter</span></button>
        </div>
      </footer>
    </div>
  );
}

function MarginRail({ highlights, root, onOpen }: { highlights: Highlight[]; root: React.RefObject<HTMLDivElement | null>; onOpen: (h: Highlight) => void }) {
  const [tops, setTops] = useState<Record<string, number>>({});
  const notes = useMemo(() => highlights.filter((h) => h.note), [highlights]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const base = el.getBoundingClientRect().top;
    const t: Record<string, number> = {};
    let floor = 0;
    for (const h of [...notes].sort((a, b) => a.startWord - b.startWord)) {
      const s = spanForWord(el, h.startWord);
      const y = s ? s.getBoundingClientRect().top - base : 0;
      t[h.id] = Math.max(y, floor);
      floor = t[h.id] + 72;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTops((cur) => (JSON.stringify(cur) === JSON.stringify(t) ? cur : t));
  }, [notes, root]);
  if (notes.length === 0) return <div className="hidden lg:block" />;
  return (
    <aside aria-label="Margin notes" className="relative hidden lg:block">
      {notes.map((h) => (
        <button key={h.id} onClick={() => onOpen(h)} className="absolute left-0 right-0 border-l-2 border-[var(--ochre)] pl-2 text-left font-serif text-sm italic leading-snug text-[var(--r-dim)] hover:text-[var(--r-fg)]" style={{ top: tops[h.id] ?? 0 }}>
          <span className="line-clamp-3">{h.note}</span>
        </button>
      ))}
    </aside>
  );
}
