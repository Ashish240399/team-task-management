import { hoursLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

type Row = { id: string; name: string; remainingHours: number; capacityHours: number; pct: number; over: boolean; laterHours?: number };

/** Dashboard: remaining assigned hours vs capacity for the next 2 weeks; over-allocation in red. */
export function WorkloadBars({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">No teammates yet.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.id} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate font-medium">{r.name}</span>
            <span className={cn("shrink-0 tabular-nums text-muted-foreground", r.over && "font-semibold text-destructive")}>
              {hoursLabel(r.remainingHours)} / {hoursLabel(r.capacityHours)}
            </span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full", r.over ? "bg-destructive" : r.pct > 80 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(100, r.pct)}%` }} />
          </div>
          {r.over && <p className="text-xs text-destructive">Over-allocated by {hoursLabel(r.remainingHours - r.capacityHours)}</p>}
          {!!r.laterHours && <p className="text-xs text-muted-foreground">+{hoursLabel(r.laterHours)} more scheduled after these 2 weeks</p>}
        </li>
      ))}
    </ul>
  );
}
