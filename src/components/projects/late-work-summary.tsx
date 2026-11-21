import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatDuration } from "@/lib/domain/time";
import { hoursLabel } from "@/lib/format";
import type { lateSummary } from "@/lib/domain/origin";
import { cn } from "@/lib/utils";

type Late = ReturnType<typeof lateSummary>;

/** How much of the scope arrived after planning, and from whom. */
export function LateWorkSummary({ late }: { late: Late }) {
  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Late work</h3>
        <p className="text-sm text-muted-foreground">
          <b className="text-foreground">{hoursLabel(late.lateHours)}</b> of {hoursLabel(late.totalHours)} planned · <b className={cn(late.latePct >= 20 ? "text-destructive" : "text-foreground")}>{late.latePct}%</b> of scope came late
        </p>
      </div>
      <Progress value={late.latePct} className="h-2 [&>div]:bg-orange-500" />
      {late.byRequester.length ? (
        <ul className="divide-y text-sm">
          {late.byRequester.map((r) => (
            <li key={`${r.origin}-${r.name}`} className="flex items-center gap-3 py-2">
              <span className={cn("size-2 shrink-0 rounded-full", r.origin === "late_missed" ? "bg-sky-500" : "bg-orange-500")} />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{r.name}</span>
                <span className="text-muted-foreground"> · {r.origin === "late_missed" ? "missed in the PRD" : "requested late"}</span>
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{r.items} item{r.items === 1 ? "" : "s"}</span>
              <span className="w-24 shrink-0 text-right tabular-nums"><b>{hoursLabel(r.hours)}</b><span className="block text-[11px] text-muted-foreground">{formatDuration(r.loggedMin)} logged</span></span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No late work — everything here was in the original plan.</p>
      )}
    </Card>
  );
}
