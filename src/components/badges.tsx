import { LedChip, Liquid, Vial, type GlyphKind, type Motion, type Tone } from "@/components/marks";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, type Status } from "@/lib/domain/workflow";

/**
 * Work status: a glass capsule that fills as the task moves along, and moves the way the state
 * feels: a drop falls into an empty To Do, In Progress bubbles, Blocked jolts, In QA is scanned,
 * Done writes its tick and Ready for prod glints.
 */
const STATUS_MARK: Record<Status, { fill: number; tone: Tone; motion: Motion; glyph?: GlyphKind }> = {
  todo: { fill: 0, tone: "muted", motion: "drip" },
  in_progress: { fill: 0.4, tone: "live", motion: "flow" },
  partial: { fill: 0.55, tone: "live", motion: "slosh" },
  paused: { fill: 0.4, tone: "warn", motion: "breathe", glyph: "paused" },
  blocked: { fill: 0.4, tone: "danger", motion: "jolt", glyph: "blocked" },
  ready_for_qa: { fill: 0.75, tone: "flow", motion: "beacon" },
  in_qa: { fill: 0.85, tone: "flow", motion: "scan", glyph: "inspect" },
  qa_failed: { fill: 0.85, tone: "danger", motion: "glitch", glyph: "failed" },
  done: { fill: 1, tone: "success", motion: "draw", glyph: "done" },
  ready_for_prod: { fill: 1, tone: "success", motion: "glint", glyph: "shipped" },
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const m = STATUS_MARK[status];
  return <Liquid fill={m.fill} tone={m.tone} motion={m.motion} glyph={m.glyph} className={className}>{STATUS_LABEL[status]}</Liquid>;
}

/** Priority: a vial filled to its level; high glows, critical fizzes. */
const PRIORITY = {
  low: { level: 1, tone: "muted" },
  medium: { level: 2, tone: "flow" },
  high: { level: 3, tone: "warn", glow: true },
  critical: { level: 3, tone: "danger", glow: true, fizz: true },
} as const;

export function PriorityBadge({ priority }: { priority: keyof typeof PRIORITY }) {
  const p = PRIORITY[priority];
  return (
    <span data-slot="mark" title={`Priority: ${priority}`} className={cn("tt-count capitalize", `tt-tone-${p.tone}`)}>
      <Vial level={p.level} tone={p.tone} glow={"glow" in p} fizz={"fizz" in p} />
      {priority}
    </span>
  );
}

/** A project's state: an indicator light with a heartbeat while active, a standby blink on hold. */
const PROJECT: Record<string, { tone: Tone; led: "on" | "pulse" | "blink" | "off"; struck?: boolean }> = {
  planning: { tone: "muted", led: "off" },
  active: { tone: "success", led: "pulse" },
  on_hold: { tone: "warn", led: "blink" },
  completed: { tone: "flow", led: "on" },
  cancelled: { tone: "danger", led: "off", struck: true },
};

export function ProjectStatusBadge({ status }: { status: string }) {
  const p = PROJECT[status] ?? PROJECT.planning;
  return <LedChip tone={p.tone} led={p.led} struck={p.struck}>{status.replace("_", " ")}</LedChip>;
}
