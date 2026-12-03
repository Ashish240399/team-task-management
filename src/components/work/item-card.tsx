"use client";
import { Clock, CornerDownRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { StatusBadge, PriorityBadge } from "@/components/badges";
import { ItemActions } from "./item-actions";
import { useWork } from "./work-provider";
import { formatDuration } from "@/lib/domain/time";
import { hoursLabel } from "@/lib/format";
import type { ItemRow } from "@/server/queries";
import { cn } from "@/lib/utils";
import { OriginTag } from "@/components/origin-tag";
import { IssueBadge } from "./issue-sheet";
import { SprintBadge } from "@/components/sprint-badge";

/** summary: a past-activity card (BUG-38) — current status only, no progress bar or issue counts. */
export function ItemCard({ item, can, extra, summary }: { item: ItemRow; can: { work: boolean; qa: boolean; recordQa: boolean }; extra?: React.ReactNode; summary?: boolean }) {
  const w = useWork();
  const pct = item.estimateHours ? Math.min(100, Math.round((item.loggedMin / (item.estimateHours * 60)) * 100)) : 0;
  const over = item.estimateHours > 0 && item.loggedMin > item.estimateHours * 60;
  const runningHere = w.running.some((timer) => timer.itemId === item.id);
  return (
    <Card className={cn("gap-3 p-4 transition-shadow hover:shadow-md", runningHere && "ring-2 ring-primary")}>
      <button className="space-y-1.5 text-left" onClick={() => w.openItem(item.id)}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {item.projectCode && <span className="font-semibold text-foreground/70">{item.projectCode}</span>}
          <SprintBadge name={item.sprintName} />
          {item.parentTitle && (
            <span className="flex items-center gap-1 truncate"><CornerDownRight className="size-3" />{item.parentTitle}</span>
          )}
        </div>
        <p className="font-medium leading-snug">{item.title}</p>
        <div className="flex flex-wrap items-center gap-2">
          {/* BUG-54: an unapproved proposal isn't normal To Do work yet. */}
          {item.isProposed ? <Badge variant="outline" className="border-warning text-warning-foreground dark:text-warning">Proposed — awaiting approval</Badge> : <StatusBadge status={item.status} />}
          {(item.priority === "high" || item.priority === "critical") && <PriorityBadge priority={item.priority} />}
          <OriginTag origin={item.origin} requestedBy={item.requestedBy} />
          {!summary && <IssueBadge issues={item.issues} />}
          {item.qaCycles > 0 && <span className="text-xs text-muted-foreground">QA round {item.qaCycles + 1}</span>}
        </div>
      </button>
      {!item.isProposed && !summary && <div className="space-y-1">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Clock className="size-3" />{formatDuration(item.loggedMin)} of {hoursLabel(item.estimateHours)}</span>
          <span className={cn(over && "font-medium text-destructive")}>{over ? "Over estimate" : `${pct}%`}</span>
        </div>
        <Progress value={pct} className={cn("h-1.5", over && "[&>div]:bg-destructive")} />
      </div>}
      {extra}
      <ItemActions item={item} can={can} issues={item.issues} />
    </Card>
  );
}
