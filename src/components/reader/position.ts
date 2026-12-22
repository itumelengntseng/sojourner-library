"use client";
/** DOM helpers that map between word indexes and what is on screen. */

export function wordSpans(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-w]"));
}

/** Scroll mode: first word whose box ends below `topPx` (viewport coords). Binary search. */
export function firstVisibleWordScroll(root: HTMLElement, topPx: number): number {
  const spans = wordSpans(root);
  if (spans.length === 0) return 0;
  let lo = 0;
  let hi = spans.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].getBoundingClientRect().bottom <= topPx) lo = mid + 1;
    else hi = mid;
  }
  return Number(spans[lo].dataset.w);
}

/** Paged mode: first word on page `page` given the page stride (column width + gap). */
export function firstWordOnPage(root: HTMLElement, page: number, stride: number): number {
  const spans = wordSpans(root);
  if (spans.length === 0) return 0;
  const left = page * stride - 2;
  let lo = 0;
  let hi = spans.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].offsetLeft < left) lo = mid + 1;
    else hi = mid;
  }
  return Number(spans[lo].dataset.w);
}

export function spanForWord(root: HTMLElement, word: number): HTMLElement | null {
  const exact = root.querySelector<HTMLElement>(`[data-w="${word}"]`);
  if (exact) return exact;
  const spans = wordSpans(root);
  let best: HTMLElement | null = spans[0] ?? null;
  for (const s of spans) {
    if (Number(s.dataset.w) <= word) best = s;
    else break;
  }
  return best;
}

/** Word range covered by the current selection inside root, or null. */
export function selectionWordRange(root: HTMLElement): { start: number; end: number; text: string; rect: DOMRect } | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  let start = Infinity;
  let end = -Infinity;
  for (const s of wordSpans(root)) {
    if (range.intersectsNode(s)) {
      const w = Number(s.dataset.w);
      if (w < start) start = w;
      if (w > end) end = w;
    } else if (end > -Infinity) break;
  }
  if (!Number.isFinite(start)) return null;
  return { start, end, text: sel.toString().trim().slice(0, 2000), rect: range.getBoundingClientRect() };
}
