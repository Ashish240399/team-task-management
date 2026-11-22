"use client";
import { MissingHint } from "@/components/missing-hint";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { createItemAction, updateItemAction } from "@/app/actions/items";
import { guardDiscard } from "@/lib/discard";
import { PRIORITIES } from "@/lib/validation";
import type { UserLite } from "@/server/queries";
import { RequestFields, type RequestValue } from "./request-fields";
import { defaultOrigin, type Origin } from "@/lib/domain/origin";

type Initial = { id?: string; title?: string; description?: string; priority?: string; assigneeId?: string | null; estimateHours?: number; qaRequired?: boolean; origin?: Origin; requestedBy?: string; requestedAt?: string };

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
  projectStatus = "planning",
  isSubtask = false,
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
}) {
  const [pending, start] = useTransition();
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
    origin: initial?.origin ?? defaultOrigin(projectStatus),
    requestedBy: initial?.requestedBy ?? adminName ?? "",
    requestedAt: initial?.requestedAt ?? new Date().toISOString(),
  });
  const title = editing ? "Edit item" : parentId ? "Add subtask" : "Add task";
  // BUG-15: closing with typed changes asks first.
  const hasInput = f.title !== (initial?.title ?? "") || f.description !== (initial?.description ?? "");

  const submit = () =>
    start(async () => {
      const input = { ...f, priority: f.priority as (typeof PRIORITIES)[number], estimateHours: Number(f.estimateHours), ...(askRequest ? req : {}) };
      const r = editing ? await updateItemAction(initial!.id!, input) : await createItemAction(projectId, parentId, input);
      if (!r.ok) return void toast.error(r.error);
      const kept = !editing && r.data && "remainderHours" in r.data ? r.data.remainderHours : 0;
      toast.success(editing ? "Saved" : kept ? `Subtask added — the other ${kept} h of the task's estimate is kept as a "Remaining work" subtask` : `${parentId ? "Subtask" : "Task"} added`);
      onOpenChange(false);
    });

  return (
    <ResponsiveDialog open={open} onOpenChange={guardDiscard(hasInput, onOpenChange)} title={title} description={parentTitle ? `Under “${parentTitle}”` : undefined}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="space-y-2">
          <Label htmlFor="it-title">Title</Label>
          <Input id="it-title" className="h-10" autoFocus maxLength={200} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Build login page" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-2 sm:col-span-1">
            <Label>Assignee</Label>
            <Select value={f.assigneeId} onValueChange={(v) => set({ assigneeId: v })}>
              <SelectTrigger aria-label="Assignee" className="h-10 w-full"><SelectValue placeholder={members.length ? "Pick a person" : "Add members to the project first"} /></SelectTrigger>
              <SelectContent>{members.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
            </Select>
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
        {askRequest && <RequestFields value={req} onChange={setReq} suggestions={requesters} adminName={adminName!} />}
        <Label className="flex items-center justify-between rounded-lg border p-3 font-normal">
          <span>
            QA required
            <span className="block text-xs text-muted-foreground">A tester must pass it before it’s Done.</span>
          </span>
          <Switch aria-label="QA required" checked={f.qaRequired} onCheckedChange={(v) => set({ qaRequired: v })} />
        </Label>
        <Button type="submit" size="lg" className="h-11 w-full" disabled={!f.title.trim() || !f.assigneeId || !f.estimateHours || (askRequest && !req.requestedBy.trim())} loading={pending}>
          {pending ? "Saving…" : editing ? "Save changes" : title}
        </Button>
        <MissingHint missing={[!f.title.trim() && "title", !f.assigneeId && "assignee", !f.estimateHours && "estimate", askRequest && !req.requestedBy.trim() && "requested by"]} />
      </form>
    </ResponsiveDialog>
  );
}
