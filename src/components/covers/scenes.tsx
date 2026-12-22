/* Code-built scene layers for covers. Each cover pairs two scenes that dissolve into one another.
   Scenes describe atmosphere and place only — never plot. viewBox 0 0 200 300. */
import type { ReactNode } from "react";

export interface Palette { sky: [string, string]; ground: string; accent: string; light: string }

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function Sky({ id, p }: { id: string; p: Palette }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.sky[0]} />
          <stop offset="1" stopColor={p.sky[1]} />
        </linearGradient>
      </defs>
      <rect width="200" height="300" fill={`url(#${id}-sky)`} />
    </>
  );
}

/** Harlem: brownstone rows, cornices, fire escapes, lit windows, a street lamp. */
export function HarlemStreet({ p, seed = 3 }: { p: Palette; seed?: number }) {
  const r = rand(seed);
  const buildings: ReactNode[] = [];
  let x = -6;
  let i = 0;
  while (x < 206) {
    const w = 30 + Math.floor(r() * 18);
    const h = 120 + Math.floor(r() * 70);
    const top = 300 - 40 - h;
    const windows: ReactNode[] = [];
    for (let wy = top + 16; wy < 250; wy += 20)
      for (let wx = x + 5; wx < x + w - 8; wx += 9)
        windows.push(<rect key={`${wx}-${wy}`} x={wx} y={wy} width="4.5" height="9" fill={r() > 0.55 ? p.light : "rgb(0 0 0 / .35)"} opacity={0.85} />);
    buildings.push(
      <g key={i++} className="cover-drift-slow">
        <rect x={x} y={top} width={w} height={h + 40} fill={p.ground} />
        <rect x={x - 1.5} y={top - 3} width={w + 3} height="4" fill={p.accent} opacity=".7" />
        {windows}
        <path d={`M${x + 4} ${top + 40} h${w - 8} M${x + 4} ${top + 80} h${w - 8}`} stroke={p.accent} strokeWidth=".8" opacity=".6" />
        <path d={`M${x + w - 10} ${top + 30} v80`} stroke="rgb(0 0 0 / .5)" strokeWidth="1" strokeDasharray="2 6" />
      </g>,
    );
    x += w + 1;
  }
  return (
    <g>
      {buildings}
      <rect y="262" width="200" height="38" fill="rgb(0 0 0 / .55)" />
      <g className="cover-lamp">
        <line x1="150" y1="262" x2="150" y2="200" stroke="#1a1410" strokeWidth="2" />
        <circle cx="150" cy="198" r="4" fill={p.light} />
        <circle cx="150" cy="198" r="22" fill={p.light} opacity=".18" />
      </g>
    </g>
  );
}

/** Free State plains: a long flat horizon, a flat-topped koppie, grass furrows, wide sky. */
export function FreeStatePlains({ p, seed = 5 }: { p: Palette; seed?: number }) {
  const r = rand(seed);
  return (
    <g>
      <circle cx="58" cy="118" r="16" fill={p.light} opacity=".85" className="cover-sun" />
      <path d="M0 214 L36 212 L52 190 L96 188 L110 210 L200 212 V300 H0 Z" fill={p.accent} opacity=".9" />
      <path d="M0 222 Q100 214 200 222 V300 H0 Z" fill={p.ground} />
      {Array.from({ length: 22 }, (_, k) => {
        const y = 230 + k * 3.4;
        return <path key={k} d={`M${-10 + r() * 20} ${y} Q100 ${y - 3 - r() * 3} ${210 - r() * 20} ${y}`} stroke="rgb(0 0 0 / .18)" strokeWidth=".7" fill="none" />;
      })}
      <g opacity=".6" className="cover-drift">
        <path d="M120 80 q12 -6 24 0 q10 -5 20 2" stroke={p.light} strokeWidth="1" fill="none" />
        <path d="M30 60 q10 -4 18 0" stroke={p.light} strokeWidth=".8" fill="none" />
      </g>
    </g>
  );
}

/** Contour lines of a map that thin into nothing. */
export function Contours({ p, seed = 9 }: { p: Palette; seed?: number }) {
  const r = rand(seed);
  const cx = 70 + r() * 60;
  const cy = 120 + r() * 60;
  return (
    <g className="cover-drift">
      {Array.from({ length: 12 }, (_, k) => {
        const rx = 14 + k * 11 + r() * 4;
        const ry = rx * (0.62 + r() * 0.2);
        return <ellipse key={k} cx={cx + r() * 6} cy={cy + r() * 6} rx={rx} ry={ry} fill="none" stroke={p.accent} strokeWidth=".9" opacity={0.85 - k * 0.06} transform={`rotate(${-18 + r() * 10} ${cx} ${cy})`} />;
      })}
      <path d="M10 250 L60 230 L110 246 L190 220" stroke={p.light} strokeWidth="1" strokeDasharray="3 4" fill="none" opacity=".7" />
    </g>
  );
}

/** Points of light in the dark — a field of stars or distant lamps. */
export function LightField({ p, seed = 11, count = 70 }: { p: Palette; seed?: number; count?: number }) {
  const r = rand(seed);
  return (
    <g>
      {Array.from({ length: count }, (_, k) => (
        <circle key={k} cx={r() * 200} cy={r() * 230} r={0.4 + r() * 1.3} fill={p.light} opacity={0.3 + r() * 0.7} className={k % 5 === 0 ? "cover-twinkle" : undefined} />
      ))}
    </g>
  );
}

/** A courtyard wall with litema relief — the lelapa. */
export function CourtyardWall({ p }: { p: Palette }) {
  return (
    <g>
      <rect y="150" width="200" height="150" fill={p.ground} />
      {Array.from({ length: 6 }, (_, row) =>
        Array.from({ length: 9 }, (_, col) => {
          const x = col * 24 - (row % 2) * 12;
          const y = 162 + row * 22;
          return <path key={`${row}-${col}`} d={`M${x} ${y + 10} l12 -10 l12 10 l-12 10 z`} fill="none" stroke={p.accent} strokeWidth="1" opacity=".75" />;
        }),
      )}
      <rect y="146" width="200" height="6" fill={p.accent} opacity=".8" />
    </g>
  );
}

/** A row of standing figures, rendered as tall stones/candles — witnesses without faces. */
export function StandingStones({ p, seed = 13 }: { p: Palette; seed?: number }) {
  const r = rand(seed);
  return (
    <g>
      <rect y="250" width="200" height="50" fill={p.ground} />
      {Array.from({ length: 9 }, (_, k) => {
        const x = 8 + k * 22 + r() * 4;
        const h = 60 + r() * 60;
        return (
          <g key={k} className={k % 3 === 0 ? "cover-lamp" : undefined}>
            <rect x={x} y={250 - h} width="10" height={h} rx="5" fill={p.accent} opacity=".85" />
            <circle cx={x + 5} cy={250 - h - 8} r="3" fill={p.light} />
            <circle cx={x + 5} cy={250 - h - 8} r="10" fill={p.light} opacity=".15" />
          </g>
        );
      })}
    </g>
  );
}

/** Ruled paper with pencil strokes — the author's table. */
export function DraftPaper({ p }: { p: Palette }) {
  return (
    <g>
      <rect x="30" y="40" width="140" height="200" fill={p.light} opacity=".92" transform="rotate(-3 100 140)" />
      {Array.from({ length: 16 }, (_, k) => (
        <path key={k} d={`M42 ${62 + k * 11} h${70 + ((k * 37) % 50)}`} stroke={p.ground} strokeWidth=".8" opacity=".55" transform="rotate(-3 100 140)" />
      ))}
    </g>
  );
}

/** A tall lit window in a dark façade. */
export function LitWindow({ p }: { p: Palette }) {
  return (
    <g>
      <rect width="200" height="300" fill={p.ground} />
      <rect x="70" y="70" width="60" height="110" fill={p.light} opacity=".9" className="cover-lamp" />
      <path d="M100 70 V180 M70 125 H130" stroke={p.ground} strokeWidth="4" />
      <path d="M60 64 H140 L132 70 H68 Z" fill={p.accent} />
      <rect x="64" y="180" width="72" height="6" fill={p.accent} />
      <path d="M70 70 L40 300 H160 L130 70" fill={p.light} opacity=".06" />
    </g>
  );
}
