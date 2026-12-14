import { Equalizer, Pill, type Fx, type Lead, type Tone } from "@/components/marks";
import { STATUS_LABEL, type Status } from "@/lib/domain/workflow";

/**
 * Work status, animated by what it means: live work has a beam orbiting its rim, waiting work a
 * slowly turning progress ring, inspection a spinning scan arc, trouble an alarm or a glitch,
 * finished work a tick that draws itself, and shipped work a holographic rim.
 */
const STATUS_PILL: Record<Status, { tone: Tone; lead: Lead; fx?: Fx }> = {
  todo: { tone: "muted", lead: { kind: "hollow" } },
  in_progress: { tone: "live", lead: { kind: "dot", motion: "ping" }, fx: "beam" },
  partial: { tone: "live", lead: { kind: "ring", progress: 0.5 } },
  paused: { tone: "warn", lead: { kind: "glyph", glyph: "pause" }, fx: "breathe" },
  blocked: { tone: "danger", lead: { kind: "glyph", glyph: "slash" }, fx: "alarm" },
  ready_for_qa: { tone: "info", lead: { kind: "ring", progress: 0.75, turning: true } },
  in_qa: { tone: "info", lead: { kind: "scan" }, fx: "beam" },
  qa_failed: { tone: "danger", lead: { kind: "glyph", glyph: "cross" }, fx: "glitch" },
  done: { tone: "success", lead: { kind: "glyph", glyph: "check", draw: true }, fx: "shimmer-once" },
  ready_for_prod: { tone: "success", lead: { kind: "glyph", glyph: "double-check", draw: true }, fx: "holo" },
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const p = STATUS_PILL[status];
  return <Pill tone={p.tone} lead={p.lead} fx={p.fx} className={className}>{STATUS_LABEL[status]}</Pill>;
}

/** Priority as an equalizer: lit to the level; critical bounces and has a beam on its rim. */
const PRIORITY = {
  low: { level: 1, tone: "muted" },
  medium: { level: 2, tone: "flow" },
  high: { level: 3, tone: "warn" },
  critical: { level: 3, tone: "danger", bounce: true },
} as const;

export function PriorityBadge({ priority }: { priority: keyof typeof PRIORITY }) {
  const p = PRIORITY[priority];
  const critical = "bounce" in p;
  return (
    <Pill tone={p.tone} fx={critical ? "beam" : undefined} title={`Priority: ${priority}`} className="capitalize">
      <span className="inline-flex items-center gap-1.5"><Equalizer level={p.level} bounce={critical} />{priority}</span>
    </Pill>
  );
}

/** A project's state: an indicator light with a heartbeat while active, a standby blink on hold. */
const PROJECT: Record<string, { tone: Tone; lead: Lead; struck?: boolean; fx?: Fx }> = {
  planning: { tone: "muted", lead: { kind: "hollow" } },
  active: { tone: "success", lead: { kind: "dot", motion: "pulse" } },
  on_hold: { tone: "warn", lead: { kind: "dot", motion: "blink" } },
  completed: { tone: "flow", lead: { kind: "glyph", glyph: "check" } },
  cancelled: { tone: "danger", lead: { kind: "hollow" }, struck: true },
};

export function ProjectStatusBadge({ status }: { status: string }) {
  const p = PROJECT[status] ?? PROJECT.planning;
  return <Pill tone={p.tone} lead={p.lead} struck={p.struck} upper>{status.replace("_", " ")}</Pill>;
}
