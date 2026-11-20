import { Badge } from "@/components/ui/badge";
import { HEALTH_LABEL, type Health } from "@/lib/domain/projection";
import { cn } from "@/lib/utils";

const STYLE: Record<Health, { cls: string; dot: string }> = {
  on_track: { cls: "bg-success/15 text-success", dot: "🟢" },
  at_risk: { cls: "bg-warning/20 text-warning-foreground dark:text-warning", dot: "🟡" },
  will_miss: { cls: "bg-destructive/10 text-destructive", dot: "🔴" },
};

export function HealthBadge({ health, className }: { health: Health; className?: string }) {
  const s = STYLE[health];
  return (
    <Badge className={cn("gap-1 border-0", s.cls, className)}>
      <span aria-hidden className="text-[8px]">{s.dot}</span>
      {HEALTH_LABEL[health]}
    </Badge>
  );
}
