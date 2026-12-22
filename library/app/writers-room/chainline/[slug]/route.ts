import { NextResponse, type NextRequest } from "next/server";
import { ownerClient } from "@/lib/writersRoom";
import { loadCardWork } from "@/lib/backupServer";
import { cardOptions, chainlineEntries, chainlineFilename } from "@/lib/chainlineCard";
import { zipStored } from "@/lib/zip";

// L1: owner-only "Send to Chainline" — the edition plus its book.json card, in one zip. Read-only.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const owner = await ownerClient();
  if (owner.reason !== "preview" && !owner.supabase) {
    return new NextResponse("Only the Keeper can send a work to Chainline.", { status: owner.reason === "signed-out" ? 401 : 403 });
  }
  const work = await loadCardWork(owner, slug);
  if (!work) return new NextResponse("No such work on the shelves.", { status: 404 });
  if (!work.chapters.some((c) => !c.archived)) return new NextResponse("This work has no chapters on the shelves to send.", { status: 400 });
  const now = new Date();
  const zip = zipStored(chainlineEntries(work, cardOptions(req.nextUrl.searchParams, work), now), now);
  return new NextResponse(zip as unknown as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${chainlineFilename(slug, now)}"`,
      "cache-control": "private, no-store",
    },
  });
}
