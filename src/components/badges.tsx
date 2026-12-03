import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, type Status } from "@/lib/domain/workflow";

const STATUS_STYLE: Record<Status, string> = {
  todo: "bg-muted text-muted-foreground",
  in_progress: "bg-primary/10 text-primary",
  partial: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  paused: "bg-warning/15 text-warning-foreground dark:text-warning",
  blocked: "bg-destructive/10 text-destructive",
  ready_for_qa: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  in_qa: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  qa_failed: "bg-destructive/10 text-destructive",
  done: "bg-success/15 text-success",
  ready_for_prod: "bg-emerald-600 text-white",
};

const DOT: Record<Status, string> = {
  todo: "bg-muted-foreground/50",
  in_progress: "bg-primary animate-pulse",
  partial: "bg-amber-500",
  paused: "bg-warning",
  blocked: "bg-destructive",
  ready_for_qa: "bg-violet-500",
  in_qa: "bg-sky-500",
  qa_failed: "bg-destructive",
  done: "bg-success",
  ready_for_prod: "bg-white",
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return (
    <Badge className={cn("gap-1.5 border-0 font-medium", STATUS_STYLE[status], className)}>
      <span className={cn("size-1.5 rounded-full", DOT[status])} />
      {STATUS_LABEL[status]}
    </Badge>
  );
}

const PRIORITY_STYLE = {
  low: "text-muted-foreground",
  medium: "text-foreground/70",
  high: "text-orange-600 dark:text-orange-400",
  critical: "text-destructive font-semibold",
} as const;

export function PriorityBadge({ priority }: { priority: keyof typeof PRIORITY_STYLE }) {
  return (
    <Badge variant="outline" className={cn("capitalize", PRIORITY_STYLE[priority])}>
      {priority}
    </Badge>
  );
}

export function ProjectStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    planning: "bg-muted text-muted-foreground",
    active: "bg-success/15 text-success",
    on_hold: "bg-warning/15 text-warning-foreground dark:text-warning",
    completed: "bg-primary/10 text-primary",
    cancelled: "bg-destructive/10 text-destructive",
  };
  return <Badge className={cn("border-0 capitalize", map[status])}>{status.replace("_", " ")}</Badge>;
}
