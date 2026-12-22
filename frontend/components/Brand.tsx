/** The DegreeBuddy waypoint D: a bold D whose inside is a route to a destination. `body` is the letter, `paper` the route (match the surface behind the letter), `accent` the destination dot. */
export function WaypointD({ body, paper, accent, className = "", style }: { body: string; paper: string; accent: string; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="13 8 42 48" aria-hidden className={`shrink-0 ${className}`} style={style}>
      <path d="M14 9H31a23 23 0 0 1 0 46H14Z" fill={body} />
      <path d="M27 46C27 38 41 41 41 33C41 26 29 28 30 21" fill="none" stroke={paper} strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="27" cy="46" r="3.8" fill={paper} />
      <circle cx="30" cy="21" r="5.2" fill={accent} />
    </svg>
  );
}

const NAVY = "#14213d";

/** App-icon style mark: the D on a rounded tile. `tint` (a school color) is the destination dot. `light` puts a white tile on a dark or colored header. */
export function BrandMark({ size = 32, tint, light = false }: { size?: number; tint?: string; light?: boolean }) {
  const tile = light ? "#ffffff" : NAVY;
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-[26%]" style={{ width: size, height: size, background: tile }}>
      <WaypointD body={light ? NAVY : "#ffffff"} paper={tile} accent={tint ?? "var(--color-accent)"} style={{ height: size * 0.66 }} />
    </span>
  );
}

/** `[D]egreeBuddy`: the waypoint D stands in for the first letter. `size` scales the whole lockup; `tint` colors the destination dot. */
export function Wordmark({ size = 32, tint, className = "", light = false, ink: inkColor, paper }: { size?: number; tint?: string; className?: string; light?: boolean; ink?: string; paper?: string }) {
  const ink = inkColor ?? (light ? "#ffffff" : NAVY);
  const surface = paper ?? (light ? NAVY : "#ffffff");
  return (
    <span className={`inline-flex items-baseline ${className}`}>
      <b className="font-display font-bold leading-none tracking-tight" style={{ fontSize: size * 0.72, color: ink }}>
        <WaypointD body={ink} paper={surface} accent={tint ?? "var(--color-accent)"} className="mr-[0.02em] inline-block align-baseline" style={{ height: "0.84em", marginBottom: "-0.03em" }} />
        <span className="font-medium">egree</span>Buddy
      </b>
    </span>
  );
}
