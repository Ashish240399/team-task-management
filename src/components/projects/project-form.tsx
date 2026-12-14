"use client";
import { MissingHint } from "@/components/missing-hint";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { createProjectAction, updateProjectAction, changeProjectDateAction } from "@/app/actions/projects";
import { PRIORITIES, PROJECT_STATUSES } from "@/lib/validation";
import type { UserLite } from "@/server/queries";
import { RequestFields, type RequestValue } from "./request-fields";

type Initial = { id: string; name: string; description: string; priority: string; status: string; memberIds: string[] };

export function MemberPicker({ users, value, onChange }: { users: UserLite[]; value: string[]; onChange: (v: string[]) => void }) {
  const people = users.filter((u) => !u.roles.includes("admin"));
  if (!people.length) return <p className="text-sm text-muted-foreground">No teammates yet — add them on the Team page.</p>;
  return (
    <div className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
      {people.map((u) => (
        <Label key={u.id} className="flex items-center gap-2 rounded-md p-2 font-normal hover:bg-muted">
          <Checkbox aria-label={u.name} checked={value.includes(u.id)} onCheckedChange={(c) => onChange(c ? [...value, u.id] : value.filter((x) => x !== u.id))} />
          <span className="truncate">{u.name}</span>
          {u.roles.includes("qa") && <span className="ml-auto text-xs text-muted-foreground">QA</span>}
        </Label>
      ))}
    </div>
  );
}

export function ProjectFormDialog({ open, onOpenChange, users, initial, requesters = [], adminName = "" }: { open: boolean; onOpenChange: (o: boolean) => void; users: UserLite[]; initial?: Initial; requesters?: string[]; adminName?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    name: initial?.name ?? "",
    code: "",
    description: initial?.description ?? "",
    priority: initial?.priority ?? "medium",
    status: initial?.status ?? "planning",
    startDate: today,
    deadline: "",
    memberIds: initial?.memberIds ?? [],
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const editing = !!initial;
  const [req, setReq] = useState<RequestValue>({ origin: "original", requestedBy: adminName, requestedAt: new Date().toISOString() });

  const submit = () =>
    start(async () => {
      const r = editing
        ? await updateProjectAction(initial!.id, { ...f, priority: f.priority as never, status: f.status as never })
        : await createProjectAction({ ...f, priority: f.priority as never, status: f.status as never, requestedBy: req.requestedBy, requestedAt: req.requestedAt });
      if (!r.ok) return void toast.error(r.error);
      toast.success(editing ? "Project saved" : "Project created");
      onOpenChange(false);
      if (!editing && r.data) router.push(`/projects/${(r.data as { id: string }).id}`);
    });

  return (
    <ResponsiveDialog panel open={open} onOpenChange={onOpenChange} title={editing ? "Edit project" : "New project"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2 space-y-2">
            <Label htmlFor="p-name">Name</Label>
            <Input id="p-name" className="h-10" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Client website" />
          </div>
          {!editing && (
            <div className="space-y-2">
              <Label htmlFor="p-code">Code</Label>
              <Input id="p-code" className="h-10 uppercase" maxLength={10} value={f.code} onChange={(e) => set({ code: e.target.value })} placeholder="WEB" />
            </div>
          )}
        </div>
        {!editing && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="p-start">Start date</Label>
              <Input id="p-start" type="date" className="h-10" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-deadline">Deadline</Label>
              <Input id="p-deadline" type="date" className="h-10" min={f.startDate} value={f.deadline} onChange={(e) => set({ deadline: e.target.value })} />
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Priority</Label>
            <Select value={f.priority} onValueChange={(v) => set({ priority: v })}>
              <SelectTrigger aria-label="Priority" className="h-10 w-full capitalize"><SelectValue /></SelectTrigger>
              <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={f.status} onValueChange={(v) => set({ status: v })}>
              <SelectTrigger aria-label="Status" className="h-10 w-full capitalize"><SelectValue /></SelectTrigger>
              <SelectContent>{PROJECT_STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s.replace("_", " ")}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="p-desc">Description</Label>
          <Textarea id="p-desc" rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} />
        </div>
        {!editing && <RequestFields value={req} onChange={setReq} suggestions={requesters} adminName={adminName} showOrigin={false} />}
        <div className="space-y-2">
          <Label>Team members</Label>
          <MemberPicker users={users} value={f.memberIds} onChange={(v) => set({ memberIds: v })} />
        </div>
        <Button type="submit" size="lg" className="h-11 w-full" disabled={!f.name.trim() || (!editing && (!f.code.trim() || !f.deadline))} loading={pending}>
          {pending ? "Saving…" : editing ? "Save project" : "Create project"}
        </Button>
        <MissingHint missing={[!f.name.trim() && "name", !editing && !f.code.trim() && "code", !editing && !f.deadline && "deadline"]} />
      </form>
    </ResponsiveDialog>
  );
}

/** other: the project's other date (start for a deadline change, deadline for a start change) — BUG-19. */
export function DateChangeDialog({ open, onOpenChange, projectId, field, current, other, initialTo, initialReason = "" }: { open: boolean; onOpenChange: (o: boolean) => void; projectId: string; field: "startDate" | "deadline"; current: string; other?: string; initialTo?: string; initialReason?: string }) {
  const [pending, start] = useTransition();
  const [to, setTo] = useState((initialTo ?? current).slice(0, 10));
  const [reason, setReason] = useState(initialReason);
  const o = other?.slice(0, 10);
  const dateErr = !o || !to ? null : field === "deadline" && to < o ? "The deadline must be on or after the start date." : field === "startDate" && to > o ? "The start must be on or before the deadline." : null;
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={field === "deadline" ? "Change deadline" : "Change start date"} description="The change is saved in the project history and members are notified.">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await changeProjectDateAction(projectId, { field, to, reason });
          if (!r.ok) return void toast.error(r.error);
          toast.success("Date changed");
          onOpenChange(false);
        });
      }}>
        <div className="space-y-2">
          <Label htmlFor="d-to">New date</Label>
          <Input id="d-to" type="date" className="h-10" min={field === "deadline" ? other?.slice(0, 10) : undefined} max={field === "startDate" ? other?.slice(0, 10) : undefined} aria-invalid={!!dateErr} aria-describedby="d-to-err" value={to} onChange={(e) => setTo(e.target.value)} />
          {dateErr && <p id="d-to-err" className="text-xs text-destructive">{dateErr}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="d-reason">Reason <span className="text-destructive" aria-hidden>*</span></Label>
          <Textarea id="d-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Client added a payments module" />
        </div>
        <Button size="lg" className="h-11 w-full" disabled={!reason.trim() || to === current.slice(0, 10) || !!dateErr} loading={pending}>Save date</Button>
        {/* BUG-52: the required reason isn't silent any more. */}
        <MissingHint missing={[to === current.slice(0, 10) && "a different date", !reason.trim() && "a reason"]} />
      </form>
    </ResponsiveDialog>
  );
}
