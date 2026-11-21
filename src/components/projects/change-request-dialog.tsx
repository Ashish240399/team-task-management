"use client";
import { useMemo, useState } from "react";
import { useBusy } from "@/hooks/use-busy";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, CalendarClock, Eye, Plus, Trash2, Undo2 } from "lucide-react";
import { RequestFields, type RequestValue } from "./request-fields";
import { DateChangeDialog } from "./project-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HealthBadge } from "@/components/health-badge";
import { applyChangeRequestAction, previewChangeRequestAction } from "@/app/actions/planning";
import type { Change } from "@/lib/domain/change-request";
import { PRIORITIES } from "@/lib/validation";
import { fmtDate, hoursLabel } from "@/lib/format";
import type { ItemRow, UserLite } from "@/server/queries";
import { cn } from "@/lib/utils";

type Preview = Extract<Awaited<ReturnType<typeof previewChangeRequestAction>>, { ok: true }>["data"];
type NewRow = { tempId: string; title: string; assigneeId: string; estimateHours: string; priority: (typeof PRIORITIES)[number]; parentId: string };

/** Screen 11: Change Request editor + preview (CHG-1, CHG-2). */
export function ChangeRequestDialog({ open, onOpenChange, projectId, items, members, deadline, requesters, adminName }: { open: boolean; onOpenChange: (o: boolean) => void; projectId: string; items: ItemRow[]; members: UserLite[]; deadline: string; requesters: string[]; adminName: string }) {
  const router = useRouter();
  const { run, isBusy, busy } = useBusy();
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [re, setRe] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [adds, setAdds] = useState<NewRow[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [req, setReq] = useState<RequestValue>({ origin: "late_stakeholder", requestedBy: "", requestedAt: new Date().toISOString() });
  const [applied, setApplied] = useState(false);
  const [extend, setExtend] = useState(false);
  const due = deadline.slice(0, 10);
  const slips = !!preview?.after.finish && preview.after.finish > due;
  const extendReason = `Late requirements: ${title || "change request"} — requested by ${req.requestedBy || "stakeholder"}, ${fmtDate(req.requestedAt, { day: "numeric", month: "short" })}`;

  const leaves = items.filter((i) => !i.hasSubtasks && !i.isProposed && i.status !== "done");
  const tasks = items.filter((i) => !i.parentId && !i.isProposed);

  const changes: Change[] = useMemo(() => {
    const out: Change[] = [];
    for (const id of removed) out.push({ kind: "remove", itemId: id });
    for (const [id, h] of Object.entries(re)) {
      const orig = items.find((i) => i.id === id);
      if (!removed.has(id) && h !== "" && Number(h) !== orig?.estimateHours) out.push({ kind: "reestimate", itemId: id, estimateHours: Number(h) });
    }
    for (const a of adds) out.push({ kind: "add", tempId: a.tempId, title: a.title, assigneeId: a.assigneeId, estimateHours: Number(a.estimateHours), priority: a.priority, parentId: a.parentId || null });
    return out;
  }, [re, removed, adds, items]);

  const dirty = () => setPreview(null);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "";

  const doPreview = () =>
    run("preview", async () => {
      const r = await previewChangeRequestAction(projectId, changes);
      if (!r.ok) return void toast.error(r.error);
      setPreview(r.data);
    });
  const apply = () =>
    run("apply", async () => {
      const r = await applyChangeRequestAction(projectId, { title, reason, changes, ...req });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Change request applied — baseline v${r.data.baseline}`);
      router.refresh();
      // If the late work pushes past the deadline, keep the dialog open to offer extending it.
      if (slips) setApplied(true);
      else onOpenChange(false);
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Change request</DialogTitle>
          <DialogDescription>Group scope changes, preview the impact on the deadline, then apply. A new baseline is saved and affected people are notified.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="cr-title">Title</Label><Input id="cr-title" className="h-10" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Add payments module" /></div>
          <div className="space-y-2"><Label htmlFor="cr-reason">Reason</Label><Input id="cr-reason" className="h-10" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Client request, 24 Nov call" /></div>
        </div>

        <RequestFields value={req} onChange={(v) => { setReq(v); }} suggestions={requesters} adminName={adminName} />

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Re-estimate or remove existing items</h3>
          <div className="max-h-64 divide-y overflow-y-auto rounded-lg border">
            {leaves.map((i) => {
              const gone = removed.has(i.id);
              return (
                <div key={i.id} className={cn("flex items-center gap-2 px-3 py-2", gone && "bg-destructive/5")}>
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-sm", gone && "line-through opacity-60")}>{i.title}</p>
                    <p className="text-xs text-muted-foreground">{name(i.assigneeId ?? "")} · now {hoursLabel(i.estimateHours)}</p>
                  </div>
                  <Input type="number" step={0.25} min={0.25} aria-label={`New estimate for ${i.title}`} className="h-9 w-20" disabled={gone} placeholder={String(i.estimateHours)} value={re[i.id] ?? ""} onChange={(e) => { setRe({ ...re, [i.id]: e.target.value }); dirty(); }} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={gone ? `Keep ${i.title}` : `Remove ${i.title}`} onClick={() => { const n = new Set(removed); if (gone) n.delete(i.id); else n.add(i.id); setRemoved(n); dirty(); }}>
                    {gone ? <Undo2 /> : <Trash2 />}
                  </Button>
                </div>
              );
            })}
            {!leaves.length && <p className="p-4 text-center text-sm text-muted-foreground">No open items.</p>}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Add new items</h3>
          {adds.map((a, idx) => {
            const set = (p: Partial<NewRow>) => { setAdds(adds.map((x, j) => (j === idx ? { ...x, ...p } : x))); dirty(); };
            return (
              <div key={a.tempId} className="grid grid-cols-2 gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_140px_80px_110px_auto]">
                <Input className="col-span-2 h-9 sm:col-span-1" placeholder="Title" aria-label="New item title" value={a.title} onChange={(e) => set({ title: e.target.value })} />
                <Select value={a.assigneeId} onValueChange={(v) => set({ assigneeId: v })}>
                  <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Assignee" /></SelectTrigger>
                  <SelectContent>{members.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
                </Select>
                <Input className="h-9" type="number" step={0.25} min={0.25} placeholder="Hours" aria-label="Estimate hours" value={a.estimateHours} onChange={(e) => set({ estimateHours: e.target.value })} />
                <Select value={a.priority} onValueChange={(v) => set({ priority: v as NewRow["priority"] })}>
                  <SelectTrigger className="h-9 w-full capitalize"><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}</SelectContent>
                </Select>
                <div className="col-span-2 flex gap-2 sm:col-span-1">
                  <Select value={a.parentId || "none"} onValueChange={(v) => set({ parentId: v === "none" ? "" : v })}>
                    <SelectTrigger className="h-9 flex-1 sm:w-32"><SelectValue placeholder="Under task" /></SelectTrigger>
                    <SelectContent><SelectItem value="none">New task</SelectItem>{tasks.map((t) => <SelectItem key={t.id} value={t.id}>Under: {t.title}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button type="button" variant="ghost" size="icon-sm" className="size-9" aria-label="Remove row" onClick={() => { setAdds(adds.filter((_, j) => j !== idx)); dirty(); }}><Trash2 /></Button>
                </div>
              </div>
            );
          })}
          <Button type="button" variant="outline" className="w-full" onClick={() => { setAdds([...adds, { tempId: crypto.randomUUID().slice(0, 8), title: "", assigneeId: "", estimateHours: "", priority: "medium", parentId: "" }]); dirty(); }}>
            <Plus />Add item
          </Button>
        </section>

        {preview && (
          <section className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <h3 className="text-sm font-semibold">Preview</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Side label="Before" s={preview.before} />
              <Side label="After" s={preview.after} highlight />
            </div>
            {slips && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                <CalendarClock className="size-4 text-destructive" />
                <span className="flex-1">This finishes after the deadline ({fmtDate(due, { day: "numeric", month: "short" })}).{applied ? " Applied — extend the deadline now?" : " You can extend the deadline after applying."}</span>
                {applied && <Button size="sm" onClick={() => setExtend(true)}>Extend deadline</Button>}
              </div>
            )}
            {preview.workload.length > 0 && (
              <div className="space-y-1 text-sm">
                <p className="font-medium">Whose queue changes</p>
                {preview.workload.map((w) => (
                  <p key={w.personId} className="flex items-center gap-2"><span className="w-32 truncate">{w.name}</span>{hoursLabel(w.before)}<ArrowRight className="size-3.5" /><b className={w.after > w.before ? "text-destructive" : "text-success"}>{hoursLabel(w.after)}</b></p>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" className="h-10" disabled={!changes.length || busy} loading={isBusy("preview")} onClick={doPreview}><Eye />Preview impact</Button>
          {applied ? (
            <Button className="h-10" variant="outline" onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <Button className="h-10" disabled={!preview || !title.trim() || !reason.trim() || !req.requestedBy.trim() || busy} loading={isBusy("apply")} onClick={apply}>Apply change request</Button>
          )}
        </div>
        {!preview && changes.length > 0 && <p className="text-right text-xs text-muted-foreground">Preview the impact before applying.</p>}
        {extend && preview?.after.finish && (
          <DateChangeDialog open onOpenChange={(o) => { if (!o) { setExtend(false); onOpenChange(false); } }} projectId={projectId} field="deadline" current={deadline} initialTo={preview.after.finish} initialReason={extendReason} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Side({ label, s, highlight }: { label: string; s: Preview["before"]; highlight?: boolean }) {
  return (
    <div className={cn("space-y-1 rounded-lg border bg-card p-3", highlight && "border-primary/40")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm">Projected finish <b>{s.finish ? fmtDate(s.finish, { day: "numeric", month: "short" }) : "—"}</b></p>
      <p className="text-sm">Planned hours <b>{hoursLabel(s.totalHours)}</b></p>
      <HealthBadge health={s.health} />
    </div>
  );
}
