import { load as loadYaml } from "js-yaml";

export type LineageCanon = "historical" | "composite" | "both";
export interface Era { id: string; label: string; from?: number; to?: number }
export interface Person { id: string; name: string; era: string; canon: LineageCanon; born?: number; died?: number; reveal_after?: string }
export type Link = { kind: "parent"; parent: string; child: string } | { kind: "spouse"; a: string; b: string };
export interface Lineage { eras: Era[]; people: Person[]; links: Link[] }

export class LineageError extends Error {
  constructor(public readonly problems: string[]) {
    super(problems.join("\n"));
  }
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** Parse and validate lineage YAML. Throws LineageError listing every problem found. */
export function parseLineage(text: string): Lineage {
  let raw: unknown;
  try {
    raw = loadYaml(text) ?? {};
  } catch (e) {
    throw new LineageError([`YAML could not be read: ${(e as Error).message.split("\n")[0]}`]);
  }
  const doc = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const problems: string[] = [];
  const arr = (k: string) => (Array.isArray(doc[k]) ? (doc[k] as Record<string, unknown>[]) : doc[k] == null ? [] : (problems.push(`\`${k}\` must be a list`), []));

  const eras: Era[] = arr("eras").map((e, i) => {
    const id = str(e?.id);
    if (!id || !SLUG.test(id)) problems.push(`eras[${i}]: id must be a lowercase slug`);
    return { id: id ?? `?${i}`, label: str(e?.label) ?? id ?? "", from: num(e?.from), to: num(e?.to) };
  });
  const eraIds = new Set(eras.map((e) => e.id));

  const people: Person[] = arr("people").map((p, i) => {
    const id = str(p?.id);
    const canon = str(p?.canon) ?? "both";
    if (!id || !SLUG.test(id)) problems.push(`people[${i}]: id must be a lowercase slug`);
    if (!str(p?.name)) problems.push(`people[${i}] (${id ?? "?"}): name is required`);
    if (!eraIds.has(String(p?.era))) problems.push(`people[${i}] (${id ?? "?"}): unknown era "${p?.era}"`);
    if (!["historical", "composite", "both"].includes(canon)) problems.push(`people[${i}] (${id ?? "?"}): canon must be historical, composite or both`);
    return { id: id ?? `?${i}`, name: str(p?.name) ?? "", era: String(p?.era), canon: canon as LineageCanon, born: num(p?.born), died: num(p?.died), reveal_after: str(p?.reveal_after) };
  });

  const seen = new Set<string>();
  for (const id of [...eras.map((e) => e.id), ...people.map((p) => p.id)]) {
    if (seen.has(id)) problems.push(`duplicate id "${id}"`);
    seen.add(id);
  }
  const personIds = new Set(people.map((p) => p.id));

  const links: Link[] = [];
  arr("links").forEach((l, i) => {
    if (l && "parent" in l) {
      const parent = String(l.parent);
      const child = String(l.child);
      for (const x of [parent, child]) if (!personIds.has(x)) problems.push(`links[${i}]: unknown person "${x}"`);
      if (parent === child) problems.push(`links[${i}]: a person cannot be their own parent`);
      links.push({ kind: "parent", parent, child });
    } else if (l && Array.isArray(l.spouse) && l.spouse.length === 2) {
      const [a, b] = l.spouse.map(String);
      for (const x of [a, b]) if (!personIds.has(x)) problems.push(`links[${i}]: unknown person "${x}"`);
      links.push({ kind: "spouse", a, b });
    } else problems.push(`links[${i}]: use { parent, child } or { spouse: [a, b] }`);
  });

  const cycle = findParentCycle(people.map((p) => p.id), links);
  if (cycle) problems.push(`ancestry loops back on itself: ${cycle.join(" → ")}`);
  if (problems.length) throw new LineageError(problems);
  return { eras, people, links };
}

function findParentCycle(ids: string[], links: Link[]): string[] | null {
  const kids = new Map<string, string[]>();
  for (const l of links) if (l.kind === "parent") kids.set(l.parent, [...(kids.get(l.parent) ?? []), l.child]);
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const visit = (n: string): string[] | null => {
    state.set(n, 1);
    stack.push(n);
    for (const c of kids.get(n) ?? []) {
      if (state.get(c) === 1) return [...stack.slice(stack.indexOf(c)), c];
      if (!state.get(c)) {
        const r = visit(c);
        if (r) return r;
      }
    }
    stack.pop();
    state.set(n, 2);
    return null;
  };
  for (const id of ids) if (!state.get(id)) {
    const r = visit(id);
    if (r) return r;
  }
  return null;
}

/** People (and links among them) present in a canon. `both` people appear in either. */
export function filterCanon(l: Lineage, canon: "historical" | "composite" | "all"): Lineage {
  if (canon === "all") return l;
  const people = l.people.filter((p) => p.canon === canon || p.canon === "both");
  const ids = new Set(people.map((p) => p.id));
  const links = l.links.filter((k) => (k.kind === "parent" ? ids.has(k.parent) && ids.has(k.child) : ids.has(k.a) && ids.has(k.b)));
  return { eras: l.eras, people, links };
}

/** Hide people whose reveal is tied to a work the reader hasn't finished. */
export function applyReveals(l: Lineage, finishedWorks: Set<string>, isOwner: boolean): Lineage {
  if (isOwner) return l;
  const people = l.people.filter((p) => !p.reveal_after || finishedWorks.has(p.reveal_after));
  const ids = new Set(people.map((p) => p.id));
  return { ...l, people, links: l.links.filter((k) => (k.kind === "parent" ? ids.has(k.parent) && ids.has(k.child) : ids.has(k.a) && ids.has(k.b))) };
}

/** Generation index per person: 0 for roots, child = max(parent) + 1; spouses share the deeper generation. */
export function generations(l: Lineage): Map<string, number> {
  const g = new Map(l.people.map((p) => [p.id, 0]));
  for (let iter = 0; iter < l.people.length + 1; iter++) {
    let changed = false;
    for (const k of l.links) {
      if (k.kind === "parent") {
        const want = (g.get(k.parent) ?? 0) + 1;
        if ((g.get(k.child) ?? 0) < want) {
          g.set(k.child, want);
          changed = true;
        }
      } else {
        const m = Math.max(g.get(k.a) ?? 0, g.get(k.b) ?? 0);
        for (const x of [k.a, k.b])
          if ((g.get(x) ?? 0) < m) {
            g.set(x, m);
            changed = true;
          }
      }
    }
    if (!changed) break;
  }
  return g;
}
