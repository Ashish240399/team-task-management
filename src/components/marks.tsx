import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The app's badges, made of the same glass and water as the rest of it. A status is a glass capsule
 * that fills with liquid as the work moves along, priority is a small vial, schedule health is a
 * glowing orb, a project's state is a chip with an indicator light and a count is a water drop.
 * Colour carries meaning: the accent for live work, red for trouble, amber for waiting, green for
 * finished, silver for everything in between. Styles live in globals.css (.tt-liquid and friends).
 */

export type Tone = "live" | "flow" | "muted" | "warn" | "danger" | "success";
const toneStyle = (tone: Tone) => `tt-tone-${tone}`;

/** Small line glyphs that ride inside a capsule. */
export type GlyphKind = "paused" | "blocked" | "failed" | "done" | "shipped" | "inspect" | "struck";

export function Glyph({ kind, draw, className }: { kind: GlyphKind; draw?: boolean; className?: string }) {
  const ring = <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.6" />;
  const paths: Record<GlyphKind, ReactNode> = {
    paused: <>{ring}<path d="M6.5 5.5v5M9.5 5.5v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>,
    blocked: <>{ring}<path d="M3.8 12.2l8.4-8.4" stroke="currentColor" strokeWidth="1.6" /></>,
    struck: <>{ring}<path d="M3.8 12.2l8.4-8.4" stroke="currentColor" strokeWidth="1.6" /></>,
    failed: <>{ring}<path d="M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>,
    inspect: <><circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M10.6 10.6l3.4 3.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></>,
    done: <path pathLength={1} d="M3.5 8.4l3 3 6-6.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
    shipped: <><path d="M3 9.5l2.6 2.6L13 4.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M8.6 12.1l.6.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></>,
  };
  return <svg viewBox="0 0 16 16" aria-hidden="true" className={cn("size-3 shrink-0", draw && "tt-draw", className)}>{paths[kind]}</svg>;
}

/**
 * How a capsule moves, chosen by what the state means: a drop falling into an empty glass (queued),
 * a rolling surface with bubbles (live work), a slosh (half done), a slow breath (on hold), a jolt
 * (blocked), a beacon (waiting for someone), a scanning light (under inspection), a glitch (failed),
 * a tick that draws itself (done) and a glint (shipped).
 */
export type Motion = "drip" | "flow" | "slosh" | "breathe" | "jolt" | "beacon" | "scan" | "glitch" | "draw" | "glint";

/** A glass capsule with liquid inside, filled to `fill` (0 to 1). */
export function Liquid({ fill, tone, glyph, motion, struck, title, className, children }: { fill: number; tone: Tone; glyph?: GlyphKind; motion?: Motion; struck?: boolean; title?: string; className?: string; children: ReactNode }) {
  return (
    <span
      data-slot="mark"
      title={title}
      data-empty={fill <= 0 || undefined}
      data-motion={motion}
      style={{ "--fill": fill } as CSSProperties}
      className={cn("tt-liquid", toneStyle(tone), className)}
    >
      {fill > 0 && <span aria-hidden="true" className="tt-liquid-fill" />}
      {glyph && <Glyph kind={glyph} draw={motion === "draw"} />}
      <span className={cn("truncate", struck && "line-through decoration-1")}>{children}</span>
      {motion === "beacon" && <span aria-hidden="true" className="tt-beacon" />}
    </span>
  );
}

/** A small glass vial filled to a level (1 to 3); `glow` lights it, `fizz` sends bubbles up it. */
export function Vial({ level, tone, fizz, glow }: { level: 1 | 2 | 3; tone: Tone; fizz?: boolean; glow?: boolean }) {
  return <span aria-hidden="true" data-fizz={fizz || undefined} data-glow={glow || undefined} style={{ "--level": level / 3 } as CSSProperties} className={cn("tt-vial", toneStyle(tone))} />;
}

/** A glossy orb that glows; `ripple` sends rings out from it, faster when it's urgent. */
export function Orb({ tone, ripple }: { tone: Tone; ripple?: "slow" | "fast" }) {
  return <span aria-hidden="true" data-ripple={ripple} className={cn("tt-orb", toneStyle(tone))} />;
}

/** A glass chip with an indicator light, like the status light on a piece of kit. */
export function LedChip({ tone, led, struck, className, children }: { tone: Tone; led: "on" | "pulse" | "blink" | "off"; struck?: boolean; className?: string; children: ReactNode }) {
  return (
    <span data-slot="mark" className={cn("tt-liquid tt-chip", toneStyle(tone), className)}>
      <span aria-hidden="true" data-led={led} className="tt-led" />
      <span className={cn(struck && "line-through decoration-1")}>{children}</span>
    </span>
  );
}

/** A count in a water drop, then what it counts; `wobble` makes the drop quiver for attention. */
export function DropCount({ count, tone, wobble, className, children }: { count: number; tone: Tone; wobble?: boolean; className?: string; children: ReactNode }) {
  return (
    <span data-slot="mark" className={cn("tt-count", toneStyle(tone), className)}>
      <span data-wobble={wobble || undefined} className="tt-drop">{count}</span>
      {children}
    </span>
  );
}
