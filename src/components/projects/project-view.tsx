"use client";
import { useMemo, useState } from "react";
import { isFinished } from "@/lib/domain/workflow";
import { ChevronRight, GitPullRequestArrow, Pencil, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusBadge, ProjectStatusBadge, PriorityBadge } from "@/components/badges";
import { HealthBadge } from "@/components/health-badge";
import { OriginTag } from "@/components/origin-tag";
import { IssueBadge } from "@/components/work/issue-sheet";
import { ProjectIssues } from "./project-issues";
import { useWork } from "@/components/work/work-provider";
import { ItemActions } from "@/components/work/item-actions";
import { Empty } from "@/components/pages/section";
import { daysLeft } from "@/components/pages/project-card";
import { ItemFormDialog } from "./item-form";
import { ProjectFormDialog, DateChangeDialog } from "./project-form";
import { ChangeRequestDialog } from "./change-request-dialog";
import { ProjectTimeline } from "./project-timeline";
import { ProjectBoard } from "./project-board";
import { ProjectChanges } from "./project-changes";
import { ProjectReport } from "./project-report";
import { buildTree, type TreeNode } from "./tree";
import { formatDuration } from "@/lib/domain/time";
import { fmtDate, hoursLabel, initials } from "@/lib/format";
import type { ItemRow, UserLite, projectDetail } from "@/server/queries";
import type { projectPlan, projectReport } from "@/server/insights";
import { cn } from "@/lib/utils";

type D = Awaited<ReturnType<typeof projectDetail>>;
type Plan = Awaited<ReturnType<typeof projectPlan>>;
type Report = Awaited<ReturnType<typeof projectReport>>;
type Proj = Plan["items"];

export function ProjectView({ d, plan, report, users, me }: { d: D; plan: Plan; report: Report; users: UserLite[]; me: { id: string; isAdmin: boolean } }) {
  const { project: p, stats } = d;
  const tree = useMemo(() => buildTree(d.items), [d.items]);
  const [addTask, setAddTask] = useState(false);
  const [cr, setCr] = useState(false);
  const [edit, setEdit] = useState(false);
  const [dateField, setDateField] = useState<"startDate" | "deadline" | null>(null);
  const memberName = (id: string | null) => d.members.find((m) => m.id === id)?.name ?? "Unassigned";
  const pct = stats?.estimateHours ? Math.round((stats.doneHours / stats.estimateHours) * 100) : 0;
  const left = daysLeft(p.deadline);
  const leaves = d.items.filter((i) => !i.hasSubtasks && !i.isProposed);
  const active = p.status === "active";
  const live = ["planning", "active", "on_hold"].includes(p.status);
  const deadline = p.deadline.slice(0, 10);
  const itemTitle = (id: string) => d.items.find((i) => i.id === id)?.title ?? "";
  const openIssues = report.issues.filter((x) => x.status === "open" || x.status === "reopened").length;

  return (
    <>
      <div className="mb-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">{p.code}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
            {p.description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{p.description}</p>}
            <p className="mt-1 text-xs text-muted-foreground">Requested by {p.requestedBy} · {fmtDate(p.requestedAt, { day: "numeric", month: "short", year: "numeric" })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ProjectStatusBadge status={p.status} />
            <PriorityBadge priority={p.priority as never} />
            {me.isAdmin && <Button variant="outline" size="sm" onClick={() => setEdit(true)}><Pencil />Edit</Button>}
            {me.isAdmin && active && <Button size="sm" onClick={() => setCr(true)}><GitPullRequestArrow />Change request</Button>}
            {me.isAdmin && !active && live && <Button size="sm" onClick={() => setAddTask(true)}><Plus />Add task</Button>}
          </div>
        </div>
        {/* BUG-40: work has started but the project is still Planning, so no baseline is saved. */}
        {me.isAdmin && p.status === "planning" && (stats?.loggedMin ?? 0) > 0 && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
            <span className="min-w-0 flex-1">Work has started, but this project is still <b>Planning</b>. Set it Active to save baseline v1 and track late work with change requests.</span>
            <Button size="sm" variant="outline" onClick={() => setEdit(true)}><Pencil />Set status</Button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <DateCard label="Start" value={p.startDate} editable={me.isAdmin} onEdit={() => setDateField("startDate")} />
          <DateCard label="Deadline" value={p.deadline} editable={me.isAdmin} onEdit={() => setDateField("deadline")} hint={left < 0 ? `${-left} day${left === -1 ? "" : "s"} late` : left === 0 ? "Due today" : `${left} day${left === 1 ? "" : "s"} left`} danger={left < 0 && p.status !== "completed"} />
          <Card className="gap-1 p-4">
            <p className="text-xs text-muted-foreground">Projected finish</p>
            <p className="text-lg font-semibold">{plan.finish ? fmtDate(plan.finish, { day: "numeric", month: "short" }) : live ? "Nothing left" : "—"}</p>
            {live && <HealthBadge health={plan.health} className="w-fit" />}
          </Card>
          <Card className="gap-1 p-4">
            <p className="text-xs text-muted-foreground">Progress (by hours)</p>
            <p className="text-2xl font-semibold">{pct}%</p>
            <Progress value={pct} className="h-1.5" />
          </Card>
          <Card className="col-span-2 gap-1 p-4 lg:col-span-1">
            <p className="text-xs text-muted-foreground">Hours</p>
            <p className="text-sm"><b>{hoursLabel(stats?.estimateHours ?? 0)}</b> planned</p>
            <p className="text-sm"><b>{formatDuration(stats?.loggedMin ?? 0)}</b> logged · <b>{hoursLabel(Object.values(plan.items).reduce((s, x) => s + x.remainingHours, 0))}</b> left</p>
            {report.late.latePct > 0 && <p className="text-xs font-medium text-orange-700 dark:text-orange-300">{report.late.latePct}% of scope came late</p>}
          </Card>
        </div>

        <div className="flex items-center gap-2">
          <Users className="size-4 text-muted-foreground" />
          <div className="flex -space-x-2">
            {d.members.map((m) => (
              <Tooltip key={m.id}>
                <TooltipTrigger asChild>
                  <Avatar tabIndex={0} title={m.name} aria-label={m.name} className="size-7 ring-2 ring-background"><AvatarFallback className="text-[10px] font-semibold">{initials(m.name)}</AvatarFallback></Avatar>
                </TooltipTrigger>
                <TooltipContent>{m.name}{m.roles.includes("qa") ? " · QA" : ""}</TooltipContent>
              </Tooltip>
            ))}
          </div>
          {!d.members.length && <span className="text-sm text-muted-foreground">No members yet{me.isAdmin ? " — use Edit to add people." : "."}</span>}
        </div>
      </div>

      <Tabs defaultValue="list">
        <div className="-mx-4 overflow-x-auto overflow-y-hidden px-4 md:mx-0 md:px-0">
          <TabsList>
            <TabsTrigger value="list">List</TabsTrigger>
            <TabsTrigger value="board">Board</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="issues">Issues{openIssues > 0 && <span className="ml-1 rounded-full bg-destructive px-1.5 text-[10px] leading-4 text-white">{openIssues}</span>}</TabsTrigger>
            <TabsTrigger value="changes">Changes</TabsTrigger>
            <TabsTrigger value="report">Report</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="list" className="pt-4">
          {tree.length ? (
            <Card className="gap-0 divide-y p-0">{tree.map((t) => <TaskRow key={t.id} t={t} me={me} memberName={memberName} plan={plan.items} />)}</Card>
          ) : (
            <Empty title="No tasks yet" hint={me.isAdmin ? "Add tasks with an assignee and an hour estimate. Break bigger ones into subtasks." : "The admin hasn’t added tasks yet."} />
          )}
        </TabsContent>

        <TabsContent value="board" className="pt-4"><ProjectBoard items={leaves} memberName={memberName} canDrag={me.isAdmin} /></TabsContent>

        <TabsContent value="timeline" className="pt-4">
          <ProjectTimeline tree={tree} plan={plan.items} today={plan.today} startDate={p.startDate.slice(0, 10)} deadline={deadline} memberName={memberName} />
        </TabsContent>

        <TabsContent value="issues" className="pt-4"><ProjectIssues issues={report.issues} code={p.code} /></TabsContent>

        <TabsContent value="changes" className="pt-4"><ProjectChanges plan={plan} dateHistory={p.dateHistory ?? []} itemTitle={itemTitle} /></TabsContent>

        <TabsContent value="report" className="pt-4"><ProjectReport r={report} health={plan.health} finish={plan.finish} deadline={deadline} /></TabsContent>
      </Tabs>

      {addTask && <ItemFormDialog open onOpenChange={setAddTask} projectId={p.id} members={d.members} requesters={d.requesters} adminName={d.adminName} projectStatus={p.status} />}
      {cr && <ChangeRequestDialog open onOpenChange={setCr} projectId={p.id} items={d.items} members={d.members} deadline={p.deadline} requesters={d.requesters} adminName={d.adminName} />}
      {edit && <ProjectFormDialog open onOpenChange={setEdit} users={users} initial={{ id: p.id, name: p.name, description: p.description, priority: p.priority, status: p.status, memberIds: p.memberIds }} />}
      {dateField && <DateChangeDialog open onOpenChange={(o) => !o && setDateField(null)} projectId={p.id} field={dateField} current={p[dateField]} other={dateField === "deadline" ? p.startDate : p.deadline} />}
    </>
  );
}

function DateCard({ label, value, hint, editable, onEdit, danger }: { label: string; value: string; hint?: string; editable: boolean; onEdit: () => void; danger?: boolean }) {
  return (
    <Card className="gap-1 p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{label}</p>
        {editable && <Button variant="ghost" size="icon-xs" aria-label={`Change ${label.toLowerCase()}`} onClick={onEdit}><Pencil /></Button>}
      </div>
      <p className="text-lg font-semibold">{fmtDate(value, { day: "numeric", month: "short", year: "numeric" })}</p>
      {hint && <p className={cn("text-xs text-muted-foreground", danger && "font-medium text-destructive")}>{hint}</p>}
    </Card>
  );
}

function TaskRow({ t, me, memberName, plan }: { t: TreeNode; me: { id: string; isAdmin: boolean }; memberName: (id: string | null) => string; plan: Proj }) {
  const [open, setOpen] = useState(true);
  const has = t.children.length > 0;
  const finishes = t.children.map((c) => plan[c.id]?.finish).filter(Boolean).sort() as string[];
  const finish = has ? finishes.at(-1) ?? null : plan[t.id]?.finish ?? null;
  return (
    <div>
      <ItemLine i={t} me={me} memberName={memberName} est={t.rollup.estimateHours} logged={t.rollup.loggedMin} finish={finish} over={plan[t.id]?.overEstimate} toggle={has ? () => setOpen((o) => !o) : undefined} open={open} />
      {has && open && (
        <div className="border-t bg-muted/20">
          {t.children.map((c) => <ItemLine key={c.id} i={c} me={me} memberName={memberName} est={c.estimateHours} logged={c.loggedMin} finish={plan[c.id]?.finish ?? null} over={plan[c.id]?.overEstimate} indent />)}
        </div>
      )}
    </div>
  );
}

function ItemLine({ i, me, memberName, est, logged, finish, over: overFlag, indent, toggle, open }: { i: ItemRow; me: { id: string; isAdmin: boolean }; memberName: (id: string | null) => string; est: number; logged: number; finish: string | null; over?: boolean; indent?: boolean; toggle?: () => void; open?: boolean }) {
  const w = useWork();
  const over = overFlag || (est > 0 && logged > est * 60);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-muted/40", indent && "pl-10")}>
      {toggle ? (
        <Button variant="ghost" size="icon-xs" onClick={toggle} aria-label={open ? "Collapse" : "Expand"}><ChevronRight className={cn("transition-transform", open && "rotate-90")} /></Button>
      ) : (
        !indent && <span className="w-6" />
      )}
      {/* BUG-25: on phones the title takes the whole row; badges wrap below it. */}
      <button className="min-w-0 flex-1 basis-[calc(100%-2.25rem)] text-left sm:basis-0" onClick={() => w.openItem(i.id)}>
        <span className="block truncate text-sm font-medium" title={i.title}>
          {i.title}
          {i.isProposed && <span className="ml-2 text-xs font-normal text-warning-foreground dark:text-warning">proposed</span>}
        </span>
        <span className="block text-xs text-muted-foreground">
          {memberName(i.assigneeId)} · <span className={cn(over && "text-destructive")}>{formatDuration(logged)} / {hoursLabel(est)}</span>
          {!isFinished(i.status) && finish && ` · finish ${fmtDate(finish, { day: "numeric", month: "short" })}`}
          {i.qaCycles > 0 && ` · ${i.qaCycles} QA fail${i.qaCycles > 1 ? "s" : ""}`}
        </span>
      </button>
      {!indent && <OriginTag origin={i.origin} requestedBy={i.requestedBy} />}
      <IssueBadge issues={i.issues} />
      <StatusBadge status={i.status} />
      <ItemActions item={i} can={{ work: i.assigneeId === me.id, qa: false, recordQa: false }} className="w-full justify-end sm:w-auto" />
    </div>
  );
}
