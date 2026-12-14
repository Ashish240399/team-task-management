import { Pill, type Fx, type Lead, type Tone } from "@/components/marks";
import { HEALTH_LABEL, type Health } from "@/lib/domain/projection";

/** Schedule health: a calm light on track, a radar ping at risk, an alarm when it will miss. */
const STYLE: Record<Health, { tone: Tone; lead: Lead; fx?: Fx }> = {
  on_track: { tone: "success", lead: { kind: "dot" } },
  at_risk: { tone: "warn", lead: { kind: "dot", motion: "ping" }, fx: "breathe" },
  will_miss: { tone: "danger", lead: { kind: "dot", motion: "ping" }, fx: "alarm" },
};

export function HealthBadge({ health, className }: { health: Health; className?: string }) {
  const s = STYLE[health];
  return <Pill tone={s.tone} lead={s.lead} fx={s.fx} className={className}>{HEALTH_LABEL[health]}</Pill>;
}
