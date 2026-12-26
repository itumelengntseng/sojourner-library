// L62: the reading ruler. Switched on in the reading room's settings, a faint band of lamplight sits behind the line
// Itu taps or clicks, and ↑/↓ move it a line, so a reader who loses their line keeps their place. Works in Scroll
// and Paged. The band is always the faintest that still shows on the page and keeps the text at 4.5:1 or better.
// The choice is kept with the reader settings in this browser; nothing goes to the server.

export type Rgb = [number, number, number];
/** A line of text on the page, measured from the top (and, when paged, the left) of the text box. */
export type RulerLine = { top: number; bottom: number; left: number };

export function parseRgb(c: string | null | undefined): Rgb | null {
  const m = /rgba?\(([^)]+)\)/.exec(c ?? "");
  if (m) { const v = m[1].split(",").slice(0, 3).map((x) => Number(x.trim())); return v.every(Number.isFinite) ? (v as Rgb) : null; }
  const h = /^#([0-9a-f]{6})$/i.exec(c ?? "");
  return h ? ([0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)) as Rgb) : null;
}

const channel = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export function contrast(a: Rgb, b: Rgb): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The faintest band (5–16% of a hue over the page) that shows (1.12:1 against the page) and keeps the text at 4.5:1.
 * Tries each hue in turn (the Library's lamplight, then the text's own colour); null if none will do. */
export function rulerBand(page: Rgb, ink: Rgb, hues: Rgb[]): Rgb | null {
  for (const hue of hues) {
    for (let a = 0.05; a <= 0.165; a += 0.01) {
      const mix = page.map((v, i) => Math.round(v * (1 - a) + hue[i] * a)) as Rgb;
      if (contrast(mix, ink) >= 4.5 && contrast(mix, page) >= 1.12) return mix;
    }
  }
  return null;
}

/** Joins the rectangles of a text's line boxes into lines (fragments side by side on one line become one). */
export function groupLines(rects: { top: number; bottom: number; left: number; height: number }[], columnWidth = 0): RulerLine[] {
  const col = (left: number) => (columnWidth > 0 ? Math.floor((left + 1) / columnWidth) * columnWidth : 0);
  const out: RulerLine[] = [];
  for (const q of rects) {
    if (q.height < 2) continue;
    const left = col(q.left);
    const same = out.find((l) => l.left === left && Math.abs(l.top - q.top) < q.height / 2);
    if (same) { same.top = Math.min(same.top, q.top); same.bottom = Math.max(same.bottom, q.bottom); }
    else out.push({ top: q.top, bottom: q.bottom, left });
  }
  return out.sort((a, b) => a.left - b.left || a.top - b.top);
}

/** The line under a point (within 24px of it), or -1. In Paged, only lines on the page the point is on. */
export function lineAt(lines: RulerLine[], y: number, left = 0): number {
  let best = -1, d = Infinity;
  lines.forEach((l, i) => {
    if (l.left !== left) return;
    const x = y >= l.top && y <= l.bottom ? 0 : Math.min(Math.abs(y - l.top), Math.abs(y - l.bottom));
    if (x < d) { d = x; best = i; }
  });
  return d <= 24 ? best : -1;
}

/** One line on or back, staying on the page (a turned page is the reader's to turn). From no line, the first. */
export function stepLine(lines: RulerLine[], at: number, dir: 1 | -1, left = 0): number {
  const page = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.left === left).map(({ i }) => i);
  if (!page.length) return -1;
  const k = page.indexOf(at);
  if (k < 0) return page[0];
  return page[Math.max(0, Math.min(page.length - 1, k + dir))];
}

/** After the text moves (size, spacing, layout), the line nearest where the band was. */
export function nearestLine(lines: RulerLine[], was: RulerLine | undefined): number {
  if (!was || !lines.length) return -1;
  const mid = (was.top + was.bottom) / 2;
  let best = 0;
  lines.forEach((l, i) => {
    const d = (x: RulerLine) => Math.abs(x.left - was.left) * 1000 + Math.abs((x.top + x.bottom) / 2 - mid);
    if (d(l) < d(lines[best])) best = i;
  });
  return best;
}
