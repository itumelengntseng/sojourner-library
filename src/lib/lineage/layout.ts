import { generations, type Lineage, type Link } from "./model";

export const COL = 168;
export const ROW = 132;
export const NODE_W = 140;
export const NODE_H = 64;

export interface LaidNode { id: string; name: string; era: string; canon: string; x: number; y: number; gen: number }
export interface LaidEdge { kind: Link["kind"]; from: string; to: string; d: string }
export interface Band { era: string; label: string; y0: number; y1: number }
export interface Layout { nodes: LaidNode[]; edges: LaidEdge[]; bands: Band[]; width: number; height: number }

/**
 * Generational layout: generation → row (top to bottom); within a row, people are ordered by
 * the average position of their parents (barycentre), with spouses kept side by side.
 * Era bands span the rows their people occupy. Pure and deterministic.
 */
export function layoutLineage(l: Lineage): Layout {
  if (l.people.length === 0) return { nodes: [], edges: [], bands: [], width: 0, height: 0 };
  const gen = generations(l);
  const fileOrder = new Map(l.people.map((p, i) => [p.id, i]));
  const parentsOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();
  for (const k of l.links) {
    if (k.kind === "parent") parentsOf.set(k.child, [...(parentsOf.get(k.child) ?? []), k.parent]);
    else {
      spousesOf.set(k.a, [...(spousesOf.get(k.a) ?? []), k.b]);
      spousesOf.set(k.b, [...(spousesOf.get(k.b) ?? []), k.a]);
    }
  }
  const maxGen = Math.max(...gen.values());
  const slot = new Map<string, number>();
  const rows: string[][] = [];

  for (let g = 0; g <= maxGen; g++) {
    const inRow = l.people.filter((p) => gen.get(p.id) === g).map((p) => p.id);
    const key = (id: string) => {
      const ps = (parentsOf.get(id) ?? []).filter((p) => slot.has(p));
      return ps.length ? ps.reduce((a, p) => a + slot.get(p)!, 0) / ps.length : Infinity;
    };
    // people with parents first by barycentre, then the rest in file order
    const sorted = [...inRow].sort((a, b) => key(a) - key(b) || fileOrder.get(a)! - fileOrder.get(b)!);
    const row: string[] = [];
    const placed = new Set<string>();
    for (const id of sorted) {
      if (placed.has(id)) continue;
      row.push(id);
      placed.add(id);
      for (const s of spousesOf.get(id) ?? []) {
        if (!placed.has(s) && gen.get(s) === g && key(s) === Infinity) {
          row.push(s);
          placed.add(s);
        }
      }
    }
    rows.push(row);
    row.forEach((id, i) => slot.set(id, i));
  }

  const widest = Math.max(...rows.map((r) => r.length));
  const width = widest * COL;
  const byId = new Map(l.people.map((p) => [p.id, p]));
  const nodes: LaidNode[] = [];
  rows.forEach((row, g) => {
    const offset = ((widest - row.length) * COL) / 2;
    row.forEach((id, i) => {
      const p = byId.get(id)!;
      nodes.push({ id, name: p.name, era: p.era, canon: p.canon, gen: g, x: offset + i * COL + COL / 2, y: g * ROW + ROW / 2 });
    });
  });
  const pos = new Map(nodes.map((n) => [n.id, n]));

  const edges: LaidEdge[] = l.links.map((k) => {
    if (k.kind === "spouse") {
      const [a, b] = [pos.get(k.a)!, pos.get(k.b)!].sort((m, n) => m.x - n.x);
      return { kind: "spouse", from: k.a, to: k.b, d: `M${a.x + NODE_W / 2} ${a.y} H${b.x - NODE_W / 2}` };
    }
    const p = pos.get(k.parent)!;
    const c = pos.get(k.child)!;
    const midY = (p.y + NODE_H / 2 + c.y - NODE_H / 2) / 2;
    return { kind: "parent", from: k.parent, to: k.child, d: `M${p.x} ${p.y + NODE_H / 2} V${midY} H${c.x} V${c.y - NODE_H / 2}` };
  });

  const bands: Band[] = l.eras
    .map((e) => {
      const gs = nodes.filter((n) => n.era === e.id).map((n) => n.gen);
      if (!gs.length) return null;
      return { era: e.id, label: e.label, y0: Math.min(...gs) * ROW, y1: (Math.max(...gs) + 1) * ROW };
    })
    .filter((b): b is Band => b !== null);

  return { nodes, edges, bands, width, height: (maxGen + 1) * ROW };
}
