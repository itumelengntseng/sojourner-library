import type { ReactNode } from "react";
import {
  Contours, CourtyardWall, DraftPaper, FreeStatePlains, HarlemStreet, LightField, LitWindow, Sky, StandingStones, type Palette,
} from "./scenes";

interface CoverSpec {
  a: { p: Palette; scene: (p: Palette) => ReactNode; caption: string };
  b: { p: Palette; scene: (p: Palette) => ReactNode; caption: string };
  band: string;
}

const dusk: Palette = { sky: ["#2b2140", "#c8753a"], ground: "#2a1d17", accent: "#8a5a34", light: "#f7dca0" };
const highveld: Palette = { sky: ["#6f8fa6", "#e9c48a"], ground: "#8b6a3a", accent: "#a5814a", light: "#fff1c9" };
const night: Palette = { sky: ["#0d1020", "#2a2a4a"], ground: "#18141c", accent: "#4a3d55", light: "#f0b955" };
const starPlain: Palette = { sky: ["#070912", "#1d2136"], ground: "#1a1712", accent: "#2c2a26", light: "#e9e1c8" };
const dawn: Palette = { sky: ["#43506b", "#f0a46a"], ground: "#2b2420", accent: "#7a5a44", light: "#ffe0a8" };
const dawnPlain: Palette = { sky: ["#93a8b8", "#f5c78e"], ground: "#9a7a46", accent: "#b28d55", light: "#fff4d6" };

/** Visual atmosphere per work — reversible; see STATE.md DECISIONS. One cover per work, shared by both canons. */
export const COVERS: Record<string, CoverSpec> = {
  "sojourner-1": {
    a: { p: dusk, scene: (p) => <HarlemStreet p={p} seed={3} />, caption: "Harlem streets at dusk" },
    b: { p: highveld, scene: (p) => <FreeStatePlains p={p} seed={5} />, caption: "Free State plains" },
    band: "#b0583a",
  },
  "sojourner-2": {
    a: { p: night, scene: (p) => <HarlemStreet p={p} seed={17} />, caption: "Harlem windows at night" },
    b: { p: starPlain, scene: (p) => <><LightField p={p} seed={4} /><FreeStatePlains p={p} seed={8} /></>, caption: "Plains under stars" },
    band: "#6f8fa6",
  },
  "sojourner-3": {
    a: { p: dawn, scene: (p) => <HarlemStreet p={p} seed={29} />, caption: "Harlem at first light" },
    b: { p: dawnPlain, scene: (p) => <FreeStatePlains p={p} seed={21} />, caption: "Plains at dawn" },
    band: "#c8872f",
  },
  queenpin: {
    a: { p: { sky: ["#140f0c", "#3a2514"], ground: "#1b120d", accent: "#c8872f", light: "#f7dca0" }, scene: (p) => <LitWindow p={p} />, caption: "A lit window" },
    b: { p: { sky: ["#140f0c", "#40281a"], ground: "#1b120d", accent: "#c8872f", light: "#f0b955" }, scene: (p) => <LightField p={p} seed={77} count={110} />, caption: "City lights" },
    band: "#c8872f",
  },
  "atlas-1": {
    a: { p: { sky: ["#e8dcc0", "#cdbb93"], ground: "#5a3a22", accent: "#5a3a22", light: "#8a5a34" }, scene: (p) => <Contours p={p} seed={9} />, caption: "A survey map" },
    b: { p: { sky: ["#0b0d17", "#1c2233"], ground: "#0b0d17", accent: "#7f9db3", light: "#e9e1c8" }, scene: (p) => <LightField p={p} seed={12} />, caption: "Unmapped dark" },
    band: "#5a3a22",
  },
  "atlas-2": {
    a: { p: { sky: ["#d9cfb6", "#b9a77f"], ground: "#3e2716", accent: "#3e2716", light: "#b0583a" }, scene: (p) => <Contours p={p} seed={31} />, caption: "A second survey" },
    b: { p: { sky: ["#11131f", "#2b2d3f"], ground: "#11131f", accent: "#b0583a", light: "#f7dca0" }, scene: (p) => <LightField p={p} seed={41} />, caption: "Lights at the edge" },
    band: "#3e2716",
  },
  "book-of-witnesses": {
    a: { p: { sky: ["#120e0b", "#2d1f16"], ground: "#120e0b", accent: "#6b4a33", light: "#f0b955" }, scene: (p) => <StandingStones p={p} />, caption: "Standing lights" },
    b: { p: { sky: ["#2a1f18", "#5a3a22"], ground: "#7a4a2e", accent: "#e1b07a", light: "#f7dca0" }, scene: (p) => <CourtyardWall p={p} />, caption: "A courtyard wall" },
    band: "#b0583a",
  },
  "draft-untitled": {
    a: { p: { sky: ["#3e2716", "#5a3a22"], ground: "#1d1915", accent: "#8a5a34", light: "#f2e8d3" }, scene: (p) => <DraftPaper p={p} />, caption: "A page in progress" },
    b: { p: { sky: ["#3e2716", "#2a1a10"], ground: "#1d1915", accent: "#8a5a34", light: "#f0b955" }, scene: (p) => <LightField p={p} seed={3} count={30} />, caption: "Lamplight" },
    band: "#7a6b5c",
  },
};

const FALLBACK: CoverSpec = COVERS["draft-untitled"];

export function Cover({ slug, title, series, size = "md", still = false, delay = 0 }: { slug: string; title: string; series?: string; size?: "sm" | "md" | "lg"; still?: boolean; delay?: number }) {
  const spec = COVERS[slug] ?? FALLBACK;
  const id = `cv-${slug}`;
  const w = size === "lg" ? "w-full max-w-[20rem]" : size === "sm" ? "w-28" : "w-full";
  return (
    <figure style={{ ["--cover-delay" as string]: `${-delay}s` }} className={`cover group relative aspect-[2/3] overflow-hidden rounded-[3px] shadow-[0_18px_40px_-12px_rgba(0,0,0,.85)] ${w} ${still ? "cover-still" : ""}`}>
      <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" role="img" aria-label={`Cover: ${spec.a.caption} dissolving into ${spec.b.caption.toLowerCase()}`}>
        <g className="cover-scene-b">
          <Sky id={`${id}-b`} p={spec.b.p} />
          {spec.b.scene(spec.b.p)}
        </g>
        <g className="cover-scene-a">
          <Sky id={`${id}-a`} p={spec.a.p} />
          {spec.a.scene(spec.a.p)}
        </g>
        <rect width="200" height="300" fill={`url(#${id}-sheen)`} />
        <defs>
          <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity=".45" />
            <stop offset=".06" stopColor="#fff" stopOpacity=".12" />
            <stop offset=".1" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity=".2" />
          </linearGradient>
        </defs>
      </svg>
      <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/60 to-transparent px-3 pb-3 pt-10 text-left">
        <span aria-hidden="true" className="mb-2 block h-[3px] w-10" style={{ background: spec.band }} />
        {series && size !== "sm" && <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-parchment-dim">{series}</span>}
        <span className={`block font-display font-semibold leading-tight text-parchment ${size === "sm" ? "text-sm" : size === "lg" ? "text-2xl" : "text-lg"}`}>{title}</span>
        <span className={`block font-display italic text-lamp-soft ${size === "sm" ? "text-[11px]" : "text-sm"}`}>Itumeleng Ntseng</span>
      </figcaption>
    </figure>
  );
}
