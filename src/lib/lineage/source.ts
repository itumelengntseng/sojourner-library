import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { applyReveals, LineageError, parseLineage, type Lineage } from "./model";

/** Reads the lineage file. LINEAGE_PATH overrides the location (used by e2e with a placeholder fixture). */
export async function loadLineage(isOwner: boolean): Promise<{ lineage: Lineage; problems: string[] }> {
  const file = path.resolve(process.cwd(), process.env.LINEAGE_PATH ?? "content/lineage/lineage.yaml");
  let text = "";
  try {
    text = await fs.readFile(file, "utf8");
  } catch {
    return { lineage: { eras: [], people: [], links: [] }, problems: [] };
  }
  try {
    // Spoiler-gated people stay server-side for guests (progress-based reveals: see BACKLOG L4).
    return { lineage: applyReveals(parseLineage(text), new Set(), isOwner), problems: [] };
  } catch (e) {
    const problems = e instanceof LineageError ? e.problems : ["The lineage file could not be read."];
    return { lineage: { eras: [], people: [], links: [] }, problems: isOwner ? problems : [] };
  }
}
