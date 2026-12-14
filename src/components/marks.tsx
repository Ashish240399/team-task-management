import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The app's badges: glass pills with a gradient rim and a soft glow, each animated by what it means.
 * Live work has a beam of light orbiting its border and a radar dot, inspection a spinning scan arc,
 * waiting a slowly turning progress ring, trouble an alarm glow or a glitch, finished work a tick
 * that draws itself and a shimmer across the label, shipped work a holographic rim.
 * Styles live in globals.css (.tt-pill and friends); every animation stops when motion is reduced.
 */

export type Tone = "live" | "info" | "flow" | "muted" | "warn" | "danger" | "success";
/** The pill's own effect. */
export type Fx = "beam" | "breathe" | "alarm" | "glitch" | "shimmer-once" | "holo";
/** What leads the label. */
export type Lead =
  | { kind: "dot"; motion?: "ping" | "pulse" | "blink" }
  | { kind: "hollow" }
  | { kind: "ring"; progress: number; turning?: boolean }
  | { kind: "scan" }
  | { kind: "glyph"; glyph: GlyphKind; draw?: boolean };
export type GlyphKind = "check" | "double-check" | "cross" | "pause" | "slash";

const GLYPH: Record<GlyphKind, ReactNode> = {
  check: <path pathLength={1} d="M3.5 8.4l3 3 6-6.3" />,
  "double-check": <><path pathLength={1} d="M1.5 8.6l2.8 2.8 5.6-6" /><path pathLength={1} d="M7.6 11.2l.4.4 6-6.3" /></>,
  cross: <path pathLength={1} d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
  pause: <path d="M6 4.5v7M10 4.5v7" />,
  slash: <><circle cx="8" cy="8" r="5.5" /><path d="M4.2 11.8l7.6-7.6" /></>,
};

function LeadMark({ lead }: { lead: Lead }) {
  switch (lead.kind) {
    case "dot":
      return <span aria-hidden="true" data-motion={lead.motion} className="tt-pill-dot" />;
    case "hollow":
      return <span aria-hidden="true" className="tt-pill-dot" data-hollow />;
    case "ring": {
      const c = 2 * Math.PI * 5;
      return (
        <svg viewBox="0 0 14 14" aria-hidden="true" data-turning={lead.turning || undefined} className="tt-pill-ring">
          <circle cx="7" cy="7" r="5" className="tt-pill-ring-track" />
          <circle cx="7" cy="7" r="5" strokeDasharray={`${c * lead.progress} ${c}`} transform="rotate(-90 7 7)" />
        </svg>
      );
    }
    case "scan":
      return (
        <svg viewBox="0 0 14 14" aria-hidden="true" className="tt-pill-scan">
          <circle cx="7" cy="7" r="5" className="tt-pill-ring-track" />
          <path d="M7 2a5 5 0 0 1 5 5" />
        </svg>
      );
    case "glyph":
      return <svg viewBox="0 0 16 16" aria-hidden="true" data-draw={lead.draw || undefined} className="tt-pill-glyph">{GLYPH[lead.glyph]}</svg>;
  }
}

/** The badge: a glass pill in a tone, led by a dot, ring or glyph, with its own effect. */
export function Pill({ tone, lead, fx, upper, struck, title, className, children }: { tone: Tone; lead?: Lead; fx?: Fx; upper?: boolean; struck?: boolean; title?: string; className?: string; children: ReactNode }) {
  return (
    <span data-slot="mark" title={title} data-fx={fx} className={cn("tt-pill", `tt-tone-${tone}`, upper && "tt-pill-upper", className)}>
      {lead && <LeadMark lead={lead} />}
      <span className={cn("tt-pill-label", struck && "line-through decoration-1")}>{children}</span>
    </span>
  );
}

/** Priority as an equalizer: bars lit to the level; critical's bars bounce. */
export function Equalizer({ level, bounce }: { level: 1 | 2 | 3; bounce?: boolean }) {
  return (
    <span aria-hidden="true" data-bounce={bounce || undefined} className="tt-eq">
      {[0, 1, 2].map((i) => <span key={i} style={{ "--h": `${45 + i * 27}%` } as CSSProperties} data-lit={i < level || undefined} />)}
    </span>
  );
}

/** A count in a glossy drop, then what it counts; `wobble` makes the drop quiver for attention. */
export function DropCount({ count, tone, wobble, className, children }: { count: number; tone: Tone; wobble?: boolean; className?: string; children: ReactNode }) {
  return (
    <span data-slot="mark" className={cn("tt-count", `tt-tone-${tone}`, className)}>
      <span data-wobble={wobble || undefined} className="tt-drop">{count}</span>
      {children}
    </span>
  );
}
