"use client";
import { CalendarDays, CornerDownRight, Pencil, Plus, TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/badges";
import { useWork } from "@/components/work/work-provider";
import { sprintPhases, sprintPhase, sprintSegments, sprintSummary, SPRINT_PHASE_LABEL, type SprintRow } from "@/lib/domain/sprints";
import { formatDuration } from "@/lib/domain/time";
import { fmtDate, hoursLabel, plural } from "@/lib/format";
import { buildTree } from "./tree";
import { SprintExportButton } from "./sprint-export-button";
import { isFinished } from "@/lib/domain/workflow";
import type { ItemRow } from "@/server/queries";

const shortDate = (date: string) => fmtDate(date, { day: "numeric", month: "short" });
export function ProjectSprints({ sprints, items, today, memberName, onCreate, onEdit, onAddTask, renderDelete, taskActionLabel = "Add task", isDeveloper = false, canExport = false, plan = {} }: { sprints: SprintRow[]; items: ItemRow[]; today: string; memberName: (id: string | null) => string; onCreate?: () => void; onEdit?: (sprint: SprintRow) => void; onAddTask?: (sprintId: string) => void; taskActionLabel?: string; renderDelete?: (sprint: SprintRow) => React.ReactNode; isDeveloper?: boolean; canExport?: boolean; plan?: Record<string, { finish: string | null }> }) {
  const w = useWork();
  if (!sprints.length) return <Card className="items-center p-10 text-center"><CalendarDays className="size-9 text-muted-foreground" /><h2 className="font-semibold">{onCreate ? "No sprints yet" : "No sprints planned yet"}</h2><p className="max-w-md text-sm text-muted-foreground">{onCreate ? "Create a sprint before adding tasks. " : ""}The default sprint has 10 working days (6 Development, 3 QA and 1 Deployment). Admins can also plan custom durations and team allocations.</p>{onCreate && <Button onClick={onCreate}><Plus />Create sprint</Button>}</Card>;
  return <div className="space-y-5">{sprints.map((s) => {
    const phases = sprintPhases(s.workingDates, s);
    const phase = sprintPhase(s.workingDates, today, s);
    const segments = sprintSegments(s.workingDates, s);
    const mine = items.filter((i) => i.sprintId === s.id);
    const summary = sprintSummary(mine);
    const tree = buildTree(mine);
    const subtaskCount = tree.reduce((count, task) => count + task.children.length, 0);
    const rollupParents = new Set(tree.filter((task) => task.hasSubtasks || task.children.some((child) => !child.isProposed)).map((task) => task.id));
    const misses = mine.filter((i) => !i.isContext && !rollupParents.has(i.id) && !i.isProposed && !isFinished(i.status) && plan[i.id] && (!plan[i.id].finish || plan[i.id].finish! > (i.plannedFinishDate ?? phases.devEnd ?? phases.endDate)));
    const missIds = new Set(misses.map((i) => i.id));
    return <section key={s.id} aria-label={s.name} data-reveal className="glass overflow-hidden rounded-xl border border-(--glass-edge)">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{s.name}</h2><p className="text-sm text-muted-foreground">{shortDate(s.startDate)} – {shortDate(phases.endDate)} · {s.workingDates.length} working {s.workingDates.length === 1 ? "day" : "days"}</p></div><div className="flex flex-wrap items-center gap-2"><Badge variant={phase === "development" ? "default" : "secondary"}>{SPRINT_PHASE_LABEL[phase]}</Badge>{onEdit && <Button variant="ghost" size="sm" onClick={() => onEdit(s)} aria-label={`Edit ${s.name}`}><Pencil />Edit</Button>}{canExport && <SprintExportButton projectId={s.projectId} sprintId={s.id} sprintName={s.name} />}{renderDelete?.(s)}{onAddTask && <Button variant="outline" size="sm" onClick={() => onAddTask(s.id)}><Plus />{taskActionLabel}</Button>}</div></div>
        <div className="grid gap-2 sm:grid-flow-col sm:auto-cols-fr">
          {segments.map(segment => <Phase key={segment.phase} label={`${segment.label} · ${plural(segment.days, "day")}`} from={segment.from} to={segment.to ?? undefined} active={phase === segment.phase} />)}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground"><span>{plural(tree.length, "task")} · {plural(subtaskCount, "subtask")}</span><span>{hoursLabel(summary.estimateHours)} planned · {formatDuration(summary.loggedMin)} logged</span><span className="ml-auto font-medium text-foreground">{summary.progress}% complete</span></div>
        <Progress value={summary.progress} className="h-1.5" />
        {misses.length > 0 && <div role="status" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <p className="font-medium">Capacity warning: {misses.length} assignment{misses.length === 1 ? "" : "s"} at risk. Sprint development ends {phases.devEnd ? shortDate(phases.devEnd) : "not allocated"}.</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">{misses.map((item) => <li key={item.id} id={`sprint-risk-${s.id}-${item.id}`}>At risk: {item.title} · {memberName(item.assigneeId)} — {plan[item.id].finish ? `forecast ${shortDate(plan[item.id].finish!)}` : "no available capacity"}; planned finish {shortDate(item.plannedFinishDate ?? phases.devEnd ?? phases.endDate)}.</li>)}</ul>
        </div>}
      </div>
      <div className="divide-y border-t">{tree.length ? tree.map((task) => <div key={task.id}>
        {[task, ...task.children].map((item, index) => { const Row = item.isContext ? "div" : "button"; const atRisk = missIds.has(item.id); return <Row key={item.id} onClick={item.isContext ? undefined : () => w.openItem(item.id)} aria-describedby={atRisk ? `sprint-risk-${s.id}-${item.id}` : undefined} className={`flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left ${item.isContext ? "bg-muted/30" : "hover:bg-muted/40"} ${index ? "border-t bg-muted/10 pl-9" : ""} ${atRisk ? "border-l-4 border-l-destructive bg-destructive/5" : ""}`}>
          {index > 0 && <CornerDownRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}<div className="min-w-0 flex-1"><p className={`truncate text-sm ${index ? "" : "font-medium"}`}>{item.title}</p><p className="text-xs text-muted-foreground">{item.isContext ? "Parent task (not assigned to you)" : memberName(item.assigneeId)} · {item.plannedStartDate && item.plannedFinishDate ? `${shortDate(item.plannedStartDate)} – ${shortDate(item.plannedFinishDate)}` : "Development dates unplanned"}{item.isProposed ? " · Proposed" : ""}</p></div>{atRisk && <span className="flex items-center gap-1 text-xs font-medium text-destructive"><TriangleAlert aria-hidden="true" className="size-4" />At risk</span>}<span className="text-xs text-muted-foreground">{hoursLabel(index ? item.estimateHours : task.rollup.estimateHours)}</span><StatusBadge status={item.status} />
        </Row>; })}
      </div>) : <p className="p-5 text-sm text-muted-foreground">{onAddTask ? "No tasks in this sprint — add the first task above." : isDeveloper ? "No tasks in this sprint assigned to you yet" : "No tasks in this sprint"}</p>}</div>
    </section>;
  })}</div>;
}

function Phase({ label, from, to, active }: { label: string; from: string; to?: string; active: boolean }) {
  return <div className={`rounded-lg border p-3 ${active ? "border-primary/40 bg-primary/10" : "bg-muted/30"}`}><p className="text-xs font-semibold">{label}</p><p className="mt-1 text-xs text-muted-foreground">{shortDate(from)}{to ? ` – ${shortDate(to)}` : ""}</p></div>;
}
