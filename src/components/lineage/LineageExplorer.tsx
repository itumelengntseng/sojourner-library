"use client";
import { useMemo, useRef, useState } from "react";
import { filterCanon, type Lineage } from "@/lib/lineage/model";
import { layoutLineage, NODE_H, NODE_W, type LaidNode } from "@/lib/lineage/layout";

type CanonFilter = "all" | "historical" | "composite";
const CANON_LABEL: Record<CanonFilter, string> = { all: "Both canons", historical: "Historically-grounded", composite: "Composite canon" };

export function LineageExplorer({ lineage }: { lineage: Lineage }) {
  const [canon, setCanon] = useState<CanonFilter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState({ k: 1, tx: 0, ty: 0 });
  const drag = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const nodeRefs = useRef(new Map<string, SVGGElement>());

  const data = useMemo(() => filterCanon(lineage, canon), [lineage, canon]);
  const lay = useMemo(() => layoutLineage(data), [data]);
  const byId = useMemo(() => new Map(lay.nodes.map((n) => [n.id, n])), [lay]);
  const rel = useMemo(() => {
    const parents = new Map<string, string[]>();
    const children = new Map<string, string[]>();
    const spouses = new Map<string, string[]>();
    const add = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
    for (const k of data.links) {
      if (k.kind === "parent") {
        add(parents, k.child, k.parent);
        add(children, k.parent, k.child);
      } else {
        add(spouses, k.a, k.b);
        add(spouses, k.b, k.a);
      }
    }
    return { parents, children, spouses };
  }, [data]);
  const eraLabel = (id: string) => data.eras.find((e) => e.id === id)?.label ?? id;
  const person = selected ? data.people.find((p) => p.id === selected) : null;

  const focus = (id?: string) => {
    if (!id) return;
    nodeRefs.current.get(id)?.focus();
  };
  const onKey = (e: React.KeyboardEvent, n: LaidNode) => {
    const row = lay.nodes.filter((x) => x.gen === n.gen).sort((a, b) => a.x - b.x);
    const i = row.findIndex((x) => x.id === n.id);
    const moves: Record<string, string | undefined> = {
      ArrowUp: rel.parents.get(n.id)?.[0],
      ArrowDown: rel.children.get(n.id)?.[0],
      ArrowLeft: row[i - 1]?.id,
      ArrowRight: row[i + 1]?.id,
    };
    if (e.key in moves) {
      e.preventDefault();
      focus(moves[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setSelected(n.id);
    }
  };

  if (lineage.people.length === 0) {
    return (
      <div className="rounded-sm bg-stone-850/70 p-8 text-center ring-1 ring-timber-700/50">
        <p className="font-display text-2xl italic text-parchment-dim">The lineage awaits its first names.</p>
        <p className="mt-2 font-mono text-xs text-muted">Written by the author only — see <code>content/lineage/lineage.yaml</code>.</p>
      </div>
    );
  }

  const pad = 40;
  const vbW = Math.max(lay.width, 320) + pad * 2;
  const vbH = lay.height + pad * 2;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Canon" className="inline-flex rounded-sm bg-stone-950/70 p-1 ring-1 ring-timber-700">
            {(Object.keys(CANON_LABEL) as CanonFilter[]).map((c) => (
              <button key={c} role="radio" aria-checked={canon === c} onClick={() => setCanon(c)} className={`rounded-sm px-3 py-1 font-display ${canon === c ? "bg-timber-500 text-parchment" : "text-parchment-dim hover:text-lamp-soft"}`}>
                {CANON_LABEL[c]}
              </button>
            ))}
          </div>
          <div className="ml-auto flex gap-1 font-mono text-xs" role="group" aria-label="Zoom">
            <button className="rounded-sm border border-timber-700 px-2 py-1 text-parchment-dim hover:border-lamp" onClick={() => setView((v) => ({ ...v, k: Math.min(2.5, v.k * 1.25) }))}><span aria-hidden="true">+</span><span className="sr-only">Zoom in</span></button>
            <button className="rounded-sm border border-timber-700 px-2 py-1 text-parchment-dim hover:border-lamp" onClick={() => setView((v) => ({ ...v, k: Math.max(0.4, v.k / 1.25) }))}><span aria-hidden="true">−</span><span className="sr-only">Zoom out</span></button>
            <button className="rounded-sm border border-timber-700 px-2 py-1 text-parchment-dim hover:border-lamp" onClick={() => setView({ k: 1, tx: 0, ty: 0 })}>Reset</button>
          </div>
        </div>
        <div
          className="relative touch-none overflow-hidden rounded-sm bg-stone-950/70 ring-1 ring-timber-700/60"
          style={{ height: "min(70dvh, 40rem)" }}
          onPointerDown={(e) => {
            if ((e.target as Element).closest("[data-person]")) return;
            drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
            setDragging(true);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) setView((v) => ({ ...v, tx: d.tx + (e.clientX - d.x), ty: d.ty + (e.clientY - d.y) }));
          }}
          onPointerUp={() => {
            drag.current = null;
            setDragging(false);
          }}
        >
          <svg
            viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`}
            className="h-full w-full"
            role="group"
            aria-label={`Family tree, ${CANON_LABEL[canon].toLowerCase()}: ${lay.nodes.length} people. Use arrow keys to move between relatives.`}
            style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.k})`, transformOrigin: "center", transition: dragging ? "none" : "transform .2s" }}
          >
            <defs>
              <pattern id="lineage-course" width="28" height="14" patternUnits="userSpaceOnUse">
                <path d="M0 14 L7 2 L14 14 L21 2 L28 14" fill="none" stroke="rgb(200 135 47 / .14)" strokeWidth="1" />
              </pattern>
            </defs>
            {lay.bands.map((b, i) => (
              <g key={b.era}>
                <rect x={-pad} y={b.y0} width={vbW} height={b.y1 - b.y0} fill={i % 2 ? "rgb(255 255 255 / .02)" : "url(#lineage-course)"} />
                <text x={-pad + 8} y={b.y0 + 16} className="fill-[var(--muted)] font-mono text-[11px] uppercase tracking-[0.2em]">{b.label}</text>
              </g>
            ))}
            {lay.edges.map((e, i) => (
              <path key={i} d={e.d} fill="none" stroke={e.kind === "spouse" ? "var(--clay)" : "var(--timber-300)"} strokeWidth={e.kind === "spouse" ? 2 : 1.5} strokeDasharray={e.kind === "spouse" ? "5 4" : undefined} />
            ))}
            {lay.nodes.map((n) => (
              <g
                key={n.id}
                data-person={n.id}
                ref={(el) => {
                  if (el) nodeRefs.current.set(n.id, el);
                  else nodeRefs.current.delete(n.id);
                }}
                role="button"
                tabIndex={0}
                aria-label={`${n.name}, ${eraLabel(n.era)}`}
                aria-pressed={selected === n.id}
                onClick={() => setSelected(n.id)}
                onKeyDown={(e) => onKey(e, n)}
                className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--focus)] [&:focus-visible>rect]:stroke-[3]"
                transform={`translate(${n.x - NODE_W / 2} ${n.y - NODE_H / 2})`}
              >
                <rect width={NODE_W} height={NODE_H} rx="6" fill={selected === n.id ? "var(--parchment)" : "var(--stone-800)"} stroke={selected === n.id ? "var(--lamp)" : "var(--timber-500)"} strokeWidth="1.5" />
                <text x={NODE_W / 2} y={28} textAnchor="middle" className={`font-display text-[17px] ${selected === n.id ? "fill-[var(--ink)]" : "fill-[var(--parchment)]"}`}>{n.name}</text>
                <text x={NODE_W / 2} y={48} textAnchor="middle" className={`font-mono text-[10px] ${selected === n.id ? "fill-[#5e4d3b]" : "fill-[var(--parchment-dim)]"}`}>
                  {n.canon === "both" ? "both canons" : n.canon}
                </text>
              </g>
            ))}
          </svg>
        </div>
        <p className="mt-2 font-mono text-[11px] text-muted">Drag to pan · arrow keys move between relatives · Enter opens a card</p>
      </div>

      <aside aria-live="polite" aria-label="Person card" className="self-start rounded-sm bg-parchment p-4 text-ink shadow-xl" data-testid="person-card">
        {person ? (
          <>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/70">{eraLabel(person.era)}</p>
            <h2 className="font-display text-2xl font-semibold">{person.name}</h2>
            {(person.born || person.died) && <p className="font-mono text-sm">{person.born ?? "?"} – {person.died ?? ""}</p>}
            <p className="font-mono text-xs text-ink/70">{person.canon === "both" ? "In both canons" : person.canon === "historical" ? "Historically-grounded canon" : "Composite canon"}</p>
            {(["parents", "spouses", "children"] as const).map((k) => {
              const ids = rel[k].get(person.id) ?? [];
              if (!ids.length) return null;
              return (
                <div key={k} className="mt-3">
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/70">{k === "spouses" ? "Partners" : k[0].toUpperCase() + k.slice(1)}</h3>
                  <ul className="flex flex-wrap gap-1">
                    {ids.map((id) => (
                      <li key={id}><button onClick={() => { setSelected(id); focus(id); }} className="rounded-sm border border-ink/30 px-2 py-0.5 font-display hover:border-clay">{byId.get(id)?.name ?? id}</button></li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </>
        ) : (
          <p className="font-display italic text-ink/75">Choose a name to read their card.</p>
        )}
      </aside>
    </div>
  );
}
