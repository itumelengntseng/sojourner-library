import { NextResponse, type NextRequest } from "next/server";
import { exportNotes } from "@/lib/ledgerStore";
import { notesFilename, seriesFileKey } from "@/lib/ledger";
import { loadCatalogue } from "@/lib/catalogueServer";
import { foldSeries } from "@/lib/seriesShelf";

// Library mode: download your notes and highlights as Markdown.
export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("work")?.slice(0, 200) || undefined;
  // L17: ?series=<name> — every work of the series, in series order (the catalogue's order).
  const seriesAsked = foldSeries(req.nextUrl.searchParams.get("series")?.slice(0, 200));
  const run = seriesAsked ? (await loadCatalogue()).works.filter((w) => foldSeries(w.series) === seriesAsked) : [];
  const series = seriesAsked ? { name: run[0]?.series?.trim().replace(/\s+/g, " ") ?? seriesAsked, slugs: run.map((w) => w.slug) } : undefined;
  const md = await exportNotes(series ? undefined : slug, series);
  if (md === null) return new NextResponse("Sign in at the front desk to export your notes.", { status: 401 });
  return new NextResponse(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${notesFilename(series ? seriesFileKey(series.name) : slug, Date.now())}"`,
      "cache-control": "private, no-store",
    },
  });
}
