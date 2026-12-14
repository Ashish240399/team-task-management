"use client";
import { MissingHint } from "@/components/missing-hint";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { createItemAction, updateItemAction } from "@/app/actions/items";
import { guardDiscard } from "@/lib/discard";
import { PRIORITIES } from "@/lib/validation";
import type { UserLite } from "@/server/queries";
import { RequestFields, type RequestValue } from "./request-fields";
import { defaultOrigin, type Origin } from "@/lib/domain/origin";
import { SprintFields, initialSchedule, scheduleRangeError } from "./sprint-fields";
import { fmtDate } from "@/lib/format";
import type { DevelopmentRange, SprintRow } from "@/lib/domain/sprints";
import { canDevelop } from "@/lib/domain/permissions";

type Initial = { id?: string; title?: string; description?: string; priority?: string; assigneeId?: string | null; estimateHours?: number; qaRequired?: boolean; origin?: Origin; requestedBy?: string; requestedAt?: string; sprintId?: string | null } & DevelopmentRange;

export function ItemFormDialog({
  open,
  onOpenChange,
  projectId,
  parentId = null,
  parentTitle,
  members,
  initial,
  lockEstimate,
  requesters = [],
  adminName,
  isSubtask = false,
  sprints = [],
  parentHasSubtasks = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  projectId: string;
  parentId?: string | null;
  parentTitle?: string;
  members: UserLite[];
  initial?: Initial;
  lockEstimate?: boolean;
  requesters?: string[];
  adminName?: string;
  projectStatus?: string;
  isSubtask?: boolean;
  sprints?: SprintRow[];
  parentHasSubtasks?: boolean;
}) {
  const [pending, start] = useTransition();
  const developers = members.filter((member) => canDevelop(member));
  const [schedule, setSchedule] = useState(() => initialSchedule(sprints, initial));
  const [rescheduleSubtasks, setRescheduleSubtasks] = useState(false);
  const shiftingChildren = parentHasSubtasks && schedule.sprintId !== initial?.sprintId;
  const editing = !!initial?.id;
  // "Late" belongs to tasks; subtasks follow their task, so they don't ask who requested them.
  const askRequest = !!adminName && !parentId && !isSubtask;
  const [f, setF] = useState({
    title: initial?.title ?? "",
    description: initial?.description ?? "",
    priority: initial?.priority ?? "medium",
    assigneeId: initial?.assigneeId ?? "",
    estimateHours: String(initial?.estimateHours ?? ""),
    qaRequired: initial?.qaRequired ?? true,
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const [req, setReq] = useState<RequestValue>({
    origin: initial?.origin ?? defaultOrigin(),
    requestedBy: initial?.requestedBy ?? adminName ?? "",
    requestedAt: initial?.requestedAt ?? new Date().toISOString(),
  });
  const title = editing ? "Edit item" : parentId ? "Add subtask" : "Add task";
  // BUG-15: closing with typed changes asks first.
  const hasInput = f.title !== (initial?.title ?? "") || f.description !== (initial?.description ?? "");

  const missingSprint = !sprints.some((sprint) => sprint.id === schedule.sprintId);
  const rangeError = !parentHasSubtasks ? scheduleRangeError(sprints, schedule) : null;
  const missing = [!f.title.trim() && "title", !!f.assigneeId && !developers.some((developer) => developer.id === f.assigneeId) && "valid developer assignee", !f.estimateHours && "estimate", missingSprint && "sprint", !parentHasSubtasks && !schedule.plannedStartDate && "development start", !parentHasSubtasks && !schedule.plannedFinishDate && "development finish", !missingSprint && !!rangeError && "valid development dates", shiftingChildren && !rescheduleSubtasks && "confirm shifting subtasks", askRequest && !req.requestedBy.trim() && "requested by"].filter((value): value is string => !!value);
  const shiftedSchedule = editing && !parentHasSubtasks && schedule.sprintId !== initial?.sprintId;
  const scheduleDate = (date: string | null | undefined) => date ? fmtDate(date, { day: "numeric", month: "short", year: "numeric" }) : "not scheduled";

  const submit = () =>
    start(async () => {
      if (missing.length || pending) return;
      const input = { ...f, ...schedule, rescheduleSubtasks, priority: f.priority as (typeof PRIORITIES)[number], estimateHours: Number(f.estimateHours), ...(askRequest ? req : {}) };
      const r = editing ? await updateItemAction(initial!.id!, input) : await createItemAction(projectId, parentId, input);
      if (!r.ok) return void toast.error(r.error);
      const kept = !editing && r.data && "remainderHours" in r.data ? r.data.remainderHours : 0;
      toast.success(editing ? "Saved" : kept ? `Subtask added — the other ${kept} h of the task's estimate is kept as a "Remaining work" subtask` : `${parentId ? "Subtask" : "Task"} added`);
      onOpenChange(false);
    });

  return (
    <ResponsiveDialog panel open={open} onOpenChange={guardDiscard(hasInput, onOpenChange)} title={title} description={parentTitle ? `Under “${parentTitle}”` : undefined}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="space-y-2">
          <Label htmlFor="it-title">Title</Label>
          <Input id="it-title" className="h-10" autoFocus maxLength={200} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Build login page" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-2 sm:col-span-1">
            <Label>Assignee (optional)</Label>
            <Select value={f.assigneeId || "unassigned"} onValueChange={(v) => set({ assigneeId: v === "unassigned" ? "" : v })}>
              <SelectTrigger aria-label="Assignee" className="h-10 w-full"><SelectValue placeholder={developers.length ? "Pick a developer" : "Add developers to the project first"} /></SelectTrigger>
              <SelectContent><SelectItem value="unassigned">Unassigned</SelectItem>{developers.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Leave unassigned so a project developer can take and start this work.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="it-est">Estimate (hours)</Label>
            <Input id="it-est" disabled={lockEstimate} title={lockEstimate ? "Active project: change estimates through a Change Request" : undefined} className="h-10" type="number" inputMode="decimal" min={0.25} step={0.25} value={f.estimateHours} onChange={(e) => set({ estimateHours: e.target.value })} placeholder="4" />
          </div>
          <div className="space-y-2">
            <Label>Priority</Label>
            <Select value={f.priority} onValueChange={(v) => set({ priority: v })}>
              <SelectTrigger aria-label="Priority" className="h-10 w-full capitalize"><SelectValue /></SelectTrigger>
              <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="it-desc">Description</Label>
          <Textarea id="it-desc" rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="What needs to be done? Acceptance criteria?" />
        </div>
        <SprintFields sprints={sprints} value={schedule} onChange={setSchedule} inherited={!!parentId || isSubtask} rollup={parentHasSubtasks} />
        {shiftedSchedule && <p role="status" className="rounded-lg border bg-muted/20 p-3 text-sm">Development schedule changes from {scheduleDate(initial?.plannedStartDate)} – {scheduleDate(initial?.plannedFinishDate)} to {scheduleDate(schedule.plannedStartDate)} – {scheduleDate(schedule.plannedFinishDate)} in the selected sprint. Review these dates before saving.</p>}
        {shiftingChildren && <Label className="flex items-start gap-2 rounded-lg border p-3 text-sm font-normal"><Checkbox checked={rescheduleSubtasks} onCheckedChange={(checked) => setRescheduleSubtasks(checked === true)} /><span>Shift all approved subtasks to the same development working-day positions in the selected sprint. Their estimates and assignees stay the same; capacity will be checked before saving.</span></Label>}
        {askRequest && <RequestFields value={req} onChange={setReq} suggestions={requesters} adminName={adminName!} />}
        <Label className="flex items-center justify-between rounded-lg border p-3 font-normal">
          <span>
            QA required
            <span className="block text-xs text-muted-foreground">A tester must pass it before it’s Done.</span>
          </span>
          <Switch aria-label="QA required" checked={f.qaRequired} onCheckedChange={(v) => set({ qaRequired: v })} />
        </Label>
        <Button type="submit" size="lg" className="h-11 w-full" disabled={missing.length > 0} title={missing.length ? `Still needed: ${missing.join(" · ")}` : undefined} loading={pending}>
          {pending ? "Saving…" : editing ? "Save changes" : title}
        </Button>
        <MissingHint missing={missing} />
      </form>
    </ResponsiveDialog>
  );
}
