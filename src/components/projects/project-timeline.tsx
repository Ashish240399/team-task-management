"use client";
import { Card } from "@/components/ui/card";
import { isFinished } from "@/lib/domain/workflow";
import { useWork } from "@/components/work/work-provider";
import { daysBetween, weekday } from "@/lib/domain/capacity";
import { fmtDate } from "@/lib/format";
import type { ItemRow } from "@/server/queries";
import type { TreeNode } from "./tree";
import { ganttRange, bar } from "./gantt";
import { cn } from "@/lib/utils";
import { OriginTag } from "@/components/origin-tag";

type Proj = Record<string, { start: string | null; finish: string | null; overEstimate: boolean }>;
const DAY = 28; // px per day

/** PRJ-6 Timeline: projected bars per item against the deadline. */
export function ProjectTimeline({ tree, plan, today, startDate, deadline, memberName }: { tree: TreeNode[]; plan: Proj; today: string; startDate: string; deadline: string; memberName: (id: string | null) => string }) {
  const w = useWork();
  const rows: (ItemRow & { depth: number; node?: TreeNode })[] = tree.filter((t) => !t.isProposed).flatMap((t) => [{ ...t, depth: 0, node: t }, ...t.children.filter((c) => !c.isProposed).map((c) => ({ ...c, depth: 1 }))]);
  const range = ganttRange({ today, startDate, deadline, finishes: [...Object.values(plan).map((p) => p.finish), ...rows.map((r) => r.plannedFinishDate ?? null)] });
  const pos = (d: string) => daysBetween(range.from, d) * DAY;
  const span = (t: TreeNode) => {
    const kids = t.children.map((c) => plan[c.id]).filter(Boolean);
    if (!kids.length) return plan[t.id];
    const starts = kids.map((k) => k.start).filter(Boolean).sort() as string[];
    const fins = kids.map((k) => k.finish).filter(Boolean).sort() as string[];
    return starts.length ? { start: starts[0], finish: fins.at(-1)!, overEstimate: kids.some((k) => k.overEstimate) } : undefined;
  };

  if (!rows.length) return <p className="py-8 text-center text-sm text-muted-foreground">No items to plan yet.</p>;
  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="flex">
        <div className="w-44 shrink-0 border-r sm:w-60">
          <div className="h-10 border-b bg-muted/40" />
          {rows.map((r) => (
            <button key={r.id} disabled={r.isContext} onClick={() => w.openItem(r.id)} className={cn("flex h-11 w-full flex-col justify-center border-b px-3 text-left hover:bg-muted/50", r.depth && "pl-6")}>
              <span className={cn("truncate text-sm", r.depth === 0 && "font-medium")}>{r.title}</span>
              <span className="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground"><span className="truncate">{r.sprintName} · {memberName(r.assigneeId)}</span><OriginTag origin={r.origin} requestedBy={r.requestedBy} className="h-4 px-1 text-[10px]" /></span>
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <div className="relative" style={{ width: range.days.length * DAY }}>
            <div className="flex h-10 border-b bg-muted/40">
              {range.days.map((d) => (
                <div key={d} className={cn("flex shrink-0 flex-col items-center justify-center text-[10px] text-muted-foreground", (weekday(d) === 0 || weekday(d) === 6) && "bg-muted/60")} style={{ width: DAY }}>
                  <span>{d.slice(8)}</span>
                  {d.endsWith("-01") || d === range.from ? <span className="font-semibold">{fmtDate(d, { month: "short" })}</span> : null}
                </div>
              ))}
            </div>
            {/* weekends */}
            {range.days.map((d) => (weekday(d) === 0 || weekday(d) === 6 ? <div key={`w${d}`} className="absolute bottom-0 top-10 bg-muted/40" style={{ left: pos(d), width: DAY }} /> : null))}
            <div className="absolute bottom-0 top-10 w-0.5 bg-primary/60" style={{ left: pos(today) + DAY / 2 }} title="Today" />
            <div className="absolute bottom-0 top-0 z-10 w-0.5 bg-destructive" style={{ left: pos(deadline) + DAY }} title="Deadline">
              <span className="absolute -left-7 top-0 rounded bg-destructive px-1 text-[9px] font-semibold text-white">Deadline</span>
            </div>
            {rows.map((r) => {
              const p = r.node ? span(r.node) : plan[r.id];
              const b = p ? bar(range.from, p.start, p.finish) : null;
              const planned = bar(range.from, r.plannedStartDate ?? null, r.plannedFinishDate ?? null);
              const late = p?.finish && p.finish > deadline;
              return (
                <div key={r.id} className="relative h-11 border-b">
                  {planned && <div title={`Planned development: ${r.plannedStartDate} → ${r.plannedFinishDate}`} className="absolute bottom-0.5 h-1.5 rounded bg-emerald-500" style={{ left: planned.offset * DAY + 2, width: Math.max(planned.length * DAY - 4, 8) }} />}
                  {isFinished(r.status) ? (
                    <span className="absolute left-2 top-3 text-xs text-success">✓ {r.status === "ready_for_prod" ? "Ready for prod" : "Done"}</span>
                  ) : b ? (
                    <button
                      onClick={() => w.openItem(r.id)}
                      disabled={r.isContext}
                      title={`${p!.start} → ${p!.finish}`}
                      className={cn("absolute top-2.5 h-6 rounded-md text-left text-[10px] font-medium text-white shadow-sm", r.depth === 0 ? "bg-primary/70" : "bg-primary", late && "bg-destructive", p!.overEstimate && "ring-2 ring-warning")}
                      style={{ left: b.offset * DAY + 2, width: Math.max(b.length * DAY - 4, 8) }}
                    >
                      <span className="block truncate px-1.5 leading-6">{b.length > 1 ? r.title : ""}</span>
                    </button>
                  ) : (
                    <span className="absolute left-2 top-3 text-xs text-muted-foreground">{r.assigneeId ? "—" : "Unassigned"}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-4 border-t px-4 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-primary" />Projected</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-500" />Planned development</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-destructive" />Finishes after deadline</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm ring-2 ring-warning" />Over estimate</span>
        <span>Dates are calculated from hours, capacity, leave and holidays.</span>
      </div>
    </Card>
  );
}
