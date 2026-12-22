/* Sotho threshold & courtyard motifs, drawn in code.
   Litema: incised geometric wall patterns of Basotho homesteads — chevrons, lozenges, furrows. */

export function LitemaBand({ className = "", tone = "var(--ochre)", height = 18 }: { className?: string; tone?: string; height?: number }) {
  const id = `litema-${height}-${tone.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg aria-hidden="true" className={className} width="100%" height={height} preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="24" height={height} patternUnits="userSpaceOnUse">
          <path d={`M0 ${height} L6 ${height / 2} L12 ${height} L18 ${height / 2} L24 ${height}`} fill="none" stroke={tone} strokeWidth="1.4" opacity=".9" />
          <path d={`M0 ${height / 2} L6 0 L12 ${height / 2} L18 0 L24 ${height / 2}`} fill="none" stroke={tone} strokeWidth="1" opacity=".55" />
          <circle cx="12" cy={height / 2} r="1.3" fill={tone} opacity=".8" />
        </pattern>
      </defs>
      <rect width="100%" height={height} fill={`url(#${id})`} />
    </svg>
  );
}

/** A lozenge field like a courtyard wall (lelapa) — for large backgrounds. */
export function LitemaField({ className = "", tone = "rgb(200 135 47 / 0.08)" }: { className?: string; tone?: string }) {
  return (
    <svg aria-hidden="true" className={className} width="100%" height="100%">
      <defs>
        <pattern id="litema-field" width="56" height="56" patternUnits="userSpaceOnUse">
          <path d="M28 2 L54 28 L28 54 L2 28 Z" fill="none" stroke={tone} strokeWidth="1.5" />
          <path d="M28 14 L42 28 L28 42 L14 28 Z" fill="none" stroke={tone} strokeWidth="1" />
          <path d="M0 0 L8 8 M56 0 L48 8 M0 56 L8 48 M56 56 L48 48" stroke={tone} strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#litema-field)" />
    </svg>
  );
}

/** Doorway of a homestead — the threshold every visitor crosses. */
export function ThresholdArch({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 120" className={className} preserveAspectRatio="xMidYMax meet">
      <path d="M10 120 V60 Q10 10 100 8 Q190 10 190 60 V120" fill="none" stroke="var(--ochre)" strokeWidth="2.5" />
      <path d="M22 120 V62 Q22 22 100 20 Q178 22 178 62 V120" fill="none" stroke="var(--clay)" strokeWidth="1.5" strokeDasharray="5 4" />
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${46 + i * 13.5} 16 l6 -7 l6 7`} fill="none" stroke="var(--ochre)" strokeWidth="1.2" opacity=".8" />
      ))}
    </svg>
  );
}

/** Hanging lamp with a warm, slow flicker (static under reduced motion). */
export function Lamp({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none ${className}`}>
      <div className="lamp-glow absolute inset-0 rounded-full" style={{ background: "radial-gradient(circle, rgb(247 220 160 / .35), rgb(240 185 85 / .12) 40%, transparent 70%)" }} />
      <svg viewBox="0 0 40 60" className="relative mx-auto h-14 w-10">
        <line x1="20" y1="0" x2="20" y2="18" stroke="var(--stone-500)" strokeWidth="1" />
        <path d="M8 30 Q20 14 32 30 Z" fill="var(--timber-700)" stroke="var(--timber-300)" strokeWidth=".8" />
        <ellipse cx="20" cy="34" rx="7" ry="5" fill="var(--lamp-soft)" />
      </svg>
    </div>
  );
}

export function Byline({ className = "" }: { className?: string }) {
  return <p className={`font-display italic tracking-wide ${className}`}>Itumeleng Ntseng</p>;
}
