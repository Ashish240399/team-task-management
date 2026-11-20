"use client";
import { useMemo, useState } from "react";
import { CalendarDays, ChevronRight, Pencil, Plus, Users, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusBadge, ProjectStatusBadge, PriorityBadge } from "@/components/badges";
import { useWork } from "@/components/work/work-provider";
import { ItemActions } from "@/components/work/item-actions";
import { Empty } from "@/components/pages/section";
import { daysLeft } from "@/components/pages/project-card";
import { ItemFormDialog } from "./item-form";
import { ProjectFormDialog, DateChangeDialog } from "./project-form";
import { buildTree, type TreeNode } from "./tree";
import { formatDuration } from "@/lib/domain/time";
import { STATUS_LABEL, type Status } from "@/lib/domain/workflow";
import { fmtDate, hoursLabel, initials } from "@/lib/format";
import type { ItemRow, UserLite, projectDetail } from "@/server/queries";
import { cn } from "@/lib/utils";

type D = Awaited<ReturnType<typeof projectDetail>>;

const BOARD: { title: string; statuses: Status[] }[] = [
  { title: "To Do", statuses: ["todo"] },
  { title: "In Progress", statuses: ["in_progress", "paused", "qa_failed"] },
  { title: "Blocked", statuses: ["blocked"] },
  { title: "QA", statuses: ["ready_for_qa", "in_qa"] },
  { title: "Done", statuses: ["done"] },
];

export function ProjectView({ d, users, me }: { d: D; users: UserLite[]; me: { id: string; isAdmin: boolean } }) {
  const { project: p, stats } = d;
  const tree = useMemo(() => buildTree(d.items), [d.items]);
  const [addTask, setAddTask] = useState(false);
  const [edit, setEdit] = useState(false);
  const [dateField, setDateField] = useState<"startDate" | "deadline" | null>(null);
  const memberName = (id: string | null) => d.members.find((m) => m.id === id)?.name ?? "Unassigned";
  const pct = stats?.estimateHours ? Math.round((stats.doneHours / stats.estimateHours) * 100) : 0;
  const left = daysLeft(p.deadline);
  const leaves = d.items.filter((i) => !i.hasSubtasks && !i.isProposed);

  return (
    <>
      <div className="mb-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">{p.code}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
            {p.description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{p.description}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ProjectStatusBadge status={p.status} />
            <PriorityBadge priority={p.priority as never} />
            {me.isAdmin && <Button variant="outline" size="sm" onClick={() => setEdit(true)}><Pencil />Edit</Button>}
            {me.isAdmin && <Button size="sm" onClick={() => setAddTask(true)}><Plus />Add task</Button>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <DateCard label="Start" value={p.startDate} editable={me.isAdmin} onEdit={() => setDateField("startDate")} />
          <DateCard label="Deadline" value={p.deadline} editable={me.isAdmin} onEdit={() => setDateField("deadline")} hint={left < 0 ? `${-left} days late` : left === 0 ? "Due today" : `${left} days left`} danger={left < 0} />
          <Card className="gap-1 p-4">
            <p className="text-xs text-muted-foreground">Progress (by hours)</p>
            <p className="text-2xl font-semibold">{pct}%</p>
            <Progress value={pct} className="h-1.5" />
          </Card>
          <Card className="gap-1 p-4">
            <p className="text-xs text-muted-foreground">Hours</p>
            <p className="text-sm"><b>{hoursLabel(stats?.estimateHours ?? 0)}</b> planned</p>
            <p className="text-sm"><b>{formatDuration(stats?.loggedMin ?? 0)}</b> logged</p>
          </Card>
        </div>

        <div className="flex items-center gap-2">
          <Users className="size-4 text-muted-foreground" />
          <div className="flex -space-x-2">
            {d.members.map((m) => (
              <Tooltip key={m.id}>
                <TooltipTrigger asChild>
                  <Avatar className="size-7 ring-2 ring-background"><AvatarFallback className="text-[10px] font-semibold">{initials(m.name)}</AvatarFallback></Avatar>
                </TooltipTrigger>
                <TooltipContent>{m.name}{m.roles.includes("qa") ? " · QA" : ""}</TooltipContent>
              </Tooltip>
            ))}
          </div>
          {!d.members.length && <span className="text-sm text-muted-foreground">No members yet{me.isAdmin ? " — use Edit to add people." : "."}</span>}
        </div>
      </div>

      <Tabs defaultValue="list">
        <TabsList>
          <TabsTrigger value="list">List</TabsTrigger>
          <TabsTrigger value="board">Board</TabsTrigger>
          <TabsTrigger value="history"><History className="size-3.5" />History</TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="pt-4">
          {tree.length ? (
            <Card className="gap-0 divide-y p-0">{tree.map((t) => <TaskRow key={t.id} t={t} me={me} memberName={memberName} />)}</Card>
          ) : (
            <Empty title="No tasks yet" hint={me.isAdmin ? "Add tasks with an assignee and an hour estimate. Break bigger ones into subtasks." : "The admin hasn’t added tasks yet."} />
          )}
        </TabsContent>

        <TabsContent value="board" className="pt-4">
          <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-5 md:px-0">
            {BOARD.map((col) => {
              const items = leaves.filter((i) => col.statuses.includes(i.status));
              return (
                <div key={col.title} className="w-72 shrink-0 snap-start space-y-2 rounded-xl bg-muted/50 p-2 md:w-auto">
                  <p className="flex items-center justify-between px-1 text-sm font-semibold">{col.title}<span className="text-xs text-muted-foreground">{items.length}</span></p>
                  {items.map((i) => <BoardCard key={i.id} i={i} memberName={memberName} />)}
                </div>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="history" className="pt-4">
          <Card className="gap-0 divide-y p-0">
            {[...(p.dateHistory ?? [])].reverse().map((h, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <CalendarDays className="size-4 text-muted-foreground" />
                <span className="font-medium">{h.field === "deadline" ? "Deadline" : "Start date"}</span>
                <span className="text-muted-foreground line-through">{fmtDate(h.from)}</span>
                <ChevronRight className="size-3.5" />
                <span className="font-medium">{fmtDate(h.to)}</span>
                <span className="text-muted-foreground">— {h.reason}</span>
                <span className="ml-auto text-xs text-muted-foreground">{fmtDate(h.at)}</span>
              </div>
            ))}
            {!p.dateHistory?.length && <p className="p-6 text-center text-sm text-muted-foreground">Dates haven’t changed since the project was created.</p>}
          </Card>
        </TabsContent>
      </Tabs>

      {addTask && <ItemFormDialog open onOpenChange={setAddTask} projectId={p.id} members={d.members} />}
      {edit && <ProjectFormDialog open onOpenChange={setEdit} users={users} initial={{ id: p.id, name: p.name, description: p.description, priority: p.priority, status: p.status, memberIds: p.memberIds }} />}
      {dateField && <DateChangeDialog open onOpenChange={(o) => !o && setDateField(null)} projectId={p.id} field={dateField} current={p[dateField]} />}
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

function TaskRow({ t, me, memberName }: { t: TreeNode; me: { id: string; isAdmin: boolean }; memberName: (id: string | null) => string }) {
  const [open, setOpen] = useState(true);
  const has = t.children.length > 0;
  return (
    <div>
      <ItemLine i={t} me={me} memberName={memberName} est={t.rollup.estimateHours} logged={t.rollup.loggedMin} toggle={has ? () => setOpen((o) => !o) : undefined} open={open} />
      {has && open && (
        <div className="border-t bg-muted/20">
          {t.children.map((c) => <ItemLine key={c.id} i={c} me={me} memberName={memberName} est={c.estimateHours} logged={c.loggedMin} indent />)}
        </div>
      )}
    </div>
  );
}

function ItemLine({ i, me, memberName, est, logged, indent, toggle, open }: { i: ItemRow; me: { id: string; isAdmin: boolean }; memberName: (id: string | null) => string; est: number; logged: number; indent?: boolean; toggle?: () => void; open?: boolean }) {
  const w = useWork();
  const over = est > 0 && logged > est * 60;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-muted/40", indent && "pl-10")}>
      {toggle ? (
        <Button variant="ghost" size="icon-xs" onClick={toggle} aria-label={open ? "Collapse" : "Expand"}><ChevronRight className={cn("transition-transform", open && "rotate-90")} /></Button>
      ) : (
        !indent && <span className="w-6" />
      )}
      <button className="min-w-0 flex-1 text-left" onClick={() => w.openItem(i.id)}>
        <span className="block truncate text-sm font-medium">{i.title}{i.isProposed && <span className="ml-2 text-xs font-normal text-warning-foreground dark:text-warning">proposed</span>}</span>
        <span className="block text-xs text-muted-foreground">{memberName(i.assigneeId)} · <span className={cn(over && "text-destructive")}>{formatDuration(logged)} / {hoursLabel(est)}</span>{i.qaCycles > 0 && ` · ${i.qaCycles} QA fail${i.qaCycles > 1 ? "s" : ""}`}</span>
      </button>
      <StatusBadge status={i.status} />
      <ItemActions item={i} can={{ work: i.assigneeId === me.id, qa: false, recordQa: false }} className="w-full justify-end sm:w-auto" />
    </div>
  );
}

function BoardCard({ i, memberName }: { i: ItemRow; memberName: (id: string | null) => string }) {
  const w = useWork();
  return (
    <button onClick={() => w.openItem(i.id)} className="block w-full space-y-2 rounded-lg border bg-card p-3 text-left shadow-xs hover:shadow-md">
      <p className="text-sm font-medium leading-snug">{i.title}</p>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">{memberName(i.assigneeId)}</span>
        <span>{formatDuration(i.loggedMin)} / {hoursLabel(i.estimateHours)}</span>
      </div>
      {i.status !== "todo" && i.status !== "done" && <span className="text-xs text-muted-foreground">{STATUS_LABEL[i.status]}</span>}
    </button>
  );
}
