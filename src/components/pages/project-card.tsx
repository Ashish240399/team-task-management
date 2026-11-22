import Link from "next/link";
import { CalendarDays, Hand } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ProjectStatusBadge } from "@/components/badges";
import { LinkPendingBar } from "@/components/shell/link-pending";
import { HealthBadge } from "@/components/health-badge";
import { formatDuration } from "@/lib/domain/time";
import { fmtDate, hoursLabel } from "@/lib/format";
import type { ProjectCard as P } from "@/server/queries";
import { cn } from "@/lib/utils";
import { daysBetween } from "@/lib/domain/capacity";
import { DEFAULT_TZ, workDateOf } from "@/lib/domain/time";

/** BUG-71: whole calendar days from today (in the app timezone) to the deadline date. */
export function daysLeft(deadline: string, now = new Date(), tz = DEFAULT_TZ) {
  return daysBetween(workDateOf(now, tz), deadline.slice(0, 10));
}

export function ProjectCard({ p }: { p: P }) {
  const pct = p.estimateHours ? Math.round((p.doneHours / p.estimateHours) * 100) : 0;
  const left = daysLeft(p.deadline);
  const late = left < 0 && p.status !== "completed";
  return (
    <Link href={`/projects/${p.id}`} className="group">
      <Card className="relative h-full gap-3 p-4 transition-shadow group-hover:shadow-md">
        <LinkPendingBar />
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">{p.code}</p>
            <p className="truncate font-semibold">{p.name}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <ProjectStatusBadge status={p.status} />
            {p.health && p.status !== "completed" && p.status !== "cancelled" && <HealthBadge health={p.health} />}
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{pct}% done · {p.doneCount}/{p.itemCount} items</span>
            <span>{hoursLabel(p.estimateHours)} planned</span>
          </div>
          <Progress value={pct} className="h-2" />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className={cn("flex items-center gap-1", late && "font-medium text-destructive", !late && left <= 3 && "font-medium text-warning-foreground dark:text-warning")}>
            <CalendarDays className="size-3.5" />
            {fmtDate(p.deadline, { day: "numeric", month: "short" })} · {late ? `${-left} d late` : left === 0 ? "due today" : `${left} d left`}
          </span>
          {p.projectedFinish && <span>Projected {fmtDate(p.projectedFinish, { day: "numeric", month: "short" })}</span>}
          <span>{formatDuration(p.loggedMin)} logged</span>
          {p.openDeps > 0 && <span className="flex items-center gap-1 text-warning-foreground dark:text-warning"><Hand className="size-3.5" />{p.openDeps} open</span>}
        </div>
      </Card>
    </Link>
  );
}
