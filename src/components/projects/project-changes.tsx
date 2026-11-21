"use client";
import { ArrowRight, CalendarDays, ChevronRight, GitPullRequestArrow, Layers } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { fmtDate, hoursLabel } from "@/lib/format";
import type { projectPlan } from "@/server/insights";
import { cn } from "@/lib/utils";

type Plan = Awaited<ReturnType<typeof projectPlan>>;
type DateChange = { field: string; from: string; to: string; reason: string; at: string };

/** CHG-3 / CHG-6: baselines, change requests and date changes in one history. */
export function ProjectChanges({ plan, dateHistory, itemTitle }: { plan: Plan; dateHistory: DateChange[]; itemTitle: (id: string) => string }) {
  const first = plan.baselines[0];
  const last = plan.baselines.at(-1);
  type Entry = { at: string; node: React.ReactNode };
  const entries: Entry[] = [
    ...plan.changeRequests.map((cr) => ({
      at: cr.appliedAt,
      node: (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <GitPullRequestArrow className="size-4 text-primary" />
            <span className="font-medium">{cr.title}</span>
            <Badge variant="outline">Baseline v{cr.baselineFrom} → v{cr.baselineTo}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{cr.reason}</p>
          {cr.requestedBy && (
            <p className="text-xs">
              Requested by <b>{cr.requestedBy}</b>{cr.requestedAt && ` · ${fmtDate(cr.requestedAt, { day: "numeric", month: "short", year: "numeric" })}`}
              {cr.origin === "late_missed" ? " · missed in the PRD" : cr.origin === "late_stakeholder" ? " · late requirement" : ""}
            </p>
          )}
          <p className="text-sm">
            Hours {hoursLabel(cr.hoursBefore)} → <b>{hoursLabel(cr.hoursAfter)}</b> ({cr.hoursAfter - cr.hoursBefore >= 0 ? "+" : ""}{hoursLabel(cr.hoursAfter - cr.hoursBefore)}) · Finish {cr.finishBefore ? fmtDate(cr.finishBefore, { day: "numeric", month: "short" }) : "—"} → <b>{cr.finishAfter ? fmtDate(cr.finishAfter, { day: "numeric", month: "short" }) : "—"}</b>
          </p>
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            {cr.changes.map((c, i) => (
              <li key={i}>{c.kind === "add" ? `+ Added “${c.title}” (${c.estimateHours} h)` : c.kind === "remove" ? `− Removed “${itemTitle(c.itemId!) || "an item"}”` : `↻ Re-estimated “${itemTitle(c.itemId!)}” to ${c.estimateHours} h`}</li>
            ))}
          </ul>
        </div>
      ),
    })),
    ...dateHistory.map((h) => ({
      at: h.at,
      node: (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <CalendarDays className="size-4 text-muted-foreground" />
          <span className="font-medium">{h.field === "deadline" ? "Deadline" : "Start date"}</span>
          <span className="text-muted-foreground line-through">{fmtDate(h.from)}</span>
          <ChevronRight className="size-3.5" />
          <span className="font-medium">{fmtDate(h.to)}</span>
          <span className="text-muted-foreground">— {h.reason}</span>
        </div>
      ),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="space-y-4">
      {first && last && (
        <Card className="flex-row flex-wrap items-center gap-3 p-4 text-sm">
          <Layers className="size-5 text-primary" />
          <span>Baseline <b>v{first.version}</b> {hoursLabel(first.totalHours)}</span>
          {last.version !== first.version && (
            <>
              <ArrowRight className="size-4 text-muted-foreground" />
              <span>
                <b>v{last.version}</b> {hoursLabel(last.totalHours)}{" "}
                <span className={cn("font-medium", last.totalHours > first.totalHours ? "text-destructive" : "text-success")}>({last.totalHours - first.totalHours >= 0 ? "+" : ""}{hoursLabel(last.totalHours - first.totalHours)})</span>
              </span>
            </>
          )}
          {!plan.baselines.length && <span className="text-muted-foreground">Baseline v1 is saved when the project becomes Active.</span>}
        </Card>
      )}
      <Card className="gap-0 divide-y p-0">
        {entries.map((e, i) => (
          <div key={i} className="flex gap-3 px-4 py-3">
            <div className="flex-1">{e.node}</div>
            <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(e.at, { day: "numeric", month: "short" })}</span>
          </div>
        ))}
        {!entries.length && <p className="p-6 text-center text-sm text-muted-foreground">No scope or date changes yet.</p>}
      </Card>
    </div>
  );
}
