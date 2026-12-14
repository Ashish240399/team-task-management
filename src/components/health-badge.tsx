import { Orb, type Tone } from "@/components/marks";
import { HEALTH_LABEL, type Health } from "@/lib/domain/projection";
import { cn } from "@/lib/utils";

/** Schedule health: a glowing orb, calm when on track, rippling when the deadline is in danger. */
const STYLE: Record<Health, { tone: Tone; ripple?: "slow" | "fast" }> = {
  on_track: { tone: "success" },
  at_risk: { tone: "warn", ripple: "slow" },
  will_miss: { tone: "danger", ripple: "fast" },
};

export function HealthBadge({ health, className }: { health: Health; className?: string }) {
  const s = STYLE[health];
  return (
    <span data-slot="mark" className={cn("tt-count", `tt-tone-${s.tone}`, className)}>
      <Orb tone={s.tone} ripple={s.ripple} />
      {HEALTH_LABEL[health]}
    </span>
  );
}
