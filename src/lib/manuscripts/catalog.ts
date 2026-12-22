import type { Category, ManuscriptSummary, Work } from "./types";

export const HALLS: { category: Category; name: string; note: string; ownerOnly?: boolean }[] = [
  { category: "sojourner", name: "The Sojourner Wing", note: "The trilogy, in both canons" },
  { category: "queenpin", name: "The Queenpin Room", note: "The spin-off" },
  { category: "atlas", name: "The Atlas Room", note: "Atlas of the Invisible" },
  { category: "witnesses", name: "The Witness Gallery", note: "Book of Witnesses" },
  { category: "drafts", name: "The Workroom", note: "Drafts — the author's table", ownerOnly: true },
];

const CANON_ORDER = { historical: 0, composite: 1 } as const;

/** Group manuscript versions into works: one work (and one cover) per `work` slug. */
export function groupWorks(items: ManuscriptSummary[]): Work[] {
  const map = new Map<string, Work>();
  for (const m of items) {
    const w = map.get(m.meta.work);
    if (!w) {
      map.set(m.meta.work, {
        slug: m.meta.work,
        title: m.meta.title,
        series: m.meta.series,
        category: m.meta.category,
        order: m.meta.order,
        visibility: m.meta.visibility,
        versions: [m],
      });
    } else {
      w.versions.push(m);
      if (m.meta.visibility === "all") w.visibility = "all";
    }
  }
  const works = [...map.values()];
  for (const w of works)
    w.versions.sort(
      (a, b) =>
        (a.meta.canon_version ? CANON_ORDER[a.meta.canon_version] : -1) -
        (b.meta.canon_version ? CANON_ORDER[b.meta.canon_version] : -1),
    );
  const hallIdx = (c: Category) => HALLS.findIndex((h) => h.category === c);
  return works.sort((a, b) => hallIdx(a.category) - hallIdx(b.category) || a.order - b.order || a.title.localeCompare(b.title));
}

export function canonLabel(v?: string): string {
  if (v === "historical") return "Historically-grounded";
  if (v === "composite") return "Composite canon";
  return "Single edition";
}
