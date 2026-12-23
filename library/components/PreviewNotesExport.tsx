"use client";

import { getWorks } from "@/lib/catalogue";
import { notesFilename, notesMarkdown, seriesFileKey, type ExportWork, type FinishInfo } from "@/lib/ledger";
import { splitParagraphs, type Highlight, type MarginNote } from "@/lib/reader";

/** Preview mode: notes live in this browser, so the export is built here too. */
// C94: `finished` (slug → finish, from the server's read of this browser's sessions) adds the Finished line.
// L17: `series` limits the file to that series' works, in its order, with the series line.
export function buildPreviewExport(read: (key: string) => string | null, now: number, slug?: string, finished: Record<string, FinishInfo> = {}, series?: { name: string; slugs: string[] }): string {
  const all = getWorks();
  const chosen = series ? series.slugs.flatMap((s) => all.filter((w) => w.slug === s)) : all.filter((w) => !slug || w.slug === slug);
  const works: ExportWork[] = chosen.map((w) => ({
    title: w.title,
    author: w.author,
    isPlaceholder: w.isPlaceholder,
    ...(finished[w.slug] ? { finished: finished[w.slug] } : {}),
    chapters: w.chapters.map((c) => {
      let saved: { notes?: MarginNote[]; highlights?: Highlight[] } = {};
      try { saved = JSON.parse(read(`soj:ann:${w.slug}:${c.position}`) ?? "{}"); } catch { /* skip damaged */ }
      const paras = splitParagraphs(c.body);
      return {
        position: c.position,
        title: c.title,
        notes: (Array.isArray(saved.notes) ? saved.notes : []).map((n) => ({
          anchorText: paras.find((p) => n.anchor >= p.start && n.anchor < p.end)?.text ?? "",
          body: String(n.body), createdAt: Number(n.createdAt) || 0,
        })),
        highlights: (Array.isArray(saved.highlights) ? saved.highlights : []).map((h) => ({
          text: c.body.slice(h.start, h.end), colour: String(h.colour), createdAt: 0,
        })),
      };
    }),
  }));
  return notesMarkdown(works, now, "", series?.name);
}

export function PreviewNotesExport({ slug, title, finished, series }: { slug?: string; title?: string; finished?: Record<string, FinishInfo>; series?: { name: string; slugs: string[] } } = {}) {
  const download = () => {
    const md = buildPreviewExport((k) => { try { return localStorage.getItem(k); } catch { return null; } }, Date.now(), slug, finished, series);
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: notesFilename(series ? seriesFileKey(series.name) : slug, Date.now()) });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (series) {
    return (
      <button type="button" onClick={download} className="font-sans text-xs text-lamplight underline underline-offset-2">
        Notes for this series<span className="sr-only">: {series.name}</span>
      </button>
    );
  }
  if (slug) {
    return (
      <button type="button" onClick={download} className="font-sans text-xs text-lamplight underline underline-offset-2">
        Notes for this book<span className="sr-only">: {title}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={download}
      className="rounded bg-lamplight px-4 py-2 font-sans text-sm font-semibold text-ink hover:bg-ember">
      Export my notes (Markdown)
    </button>
  );
}
