"use client";
import { useState, useTransition } from "react";
import { useBusy } from "@/hooks/use-busy";
import { toast } from "sonner";
import { ArrowRight, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dependencyAction } from "@/app/actions/work";
import { convertDependencyAction } from "@/app/actions/admin";
import { ResponsiveDialog } from "./work-provider";
import { Label } from "@/components/ui/label";
import { DEP_LABEL, type DepAction } from "@/lib/domain/dependencies";
import { fmtDate, timeAgo } from "@/lib/format";
import type { DepRow } from "@/server/queries";
import { useWork } from "./work-provider";
import { cn } from "@/lib/utils";
import { Pill, type Fx, type Lead, type Tone } from "@/components/marks";
import { SprintFields, initialSchedule } from "@/components/projects/sprint-fields";
import { sprintChoicesAction } from "@/app/actions/sprints";
import type { SprintRow } from "@/lib/domain/sprints";

/** A dependency hand-off: an open one pings, acknowledged waits, delivered is being checked, resolved is ticked. */
const STEP: Record<string, { tone: Tone; lead: Lead; fx?: Fx }> = {
  open: { tone: "danger", lead: { kind: "dot", motion: "ping" } },
  acknowledged: { tone: "warn", lead: { kind: "ring", progress: 0.5, turning: true }, fx: "breathe" },
  delivered: { tone: "info", lead: { kind: "scan" } },
  resolved: { tone: "success", lead: { kind: "glyph", glyph: "check", draw: true }, fx: "shimmer-once" },
};

export function DependencyList({ deps, me, isAdmin, empty = "Nothing here.", showItem = true, readOnly = false }: { readOnly?: boolean; deps: DepRow[]; me: string; isAdmin?: boolean; empty?: string; showItem?: boolean }) {
  if (!deps.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2">
      {deps.map((d) => <DependencyRow key={d.id} d={d} me={me} isAdmin={isAdmin} showItem={showItem} readOnly={readOnly} />)}
    </ul>
  );
}

function DependencyRow({ d, me, isAdmin, showItem, readOnly }: { readOnly: boolean; d: DepRow; me: string; isAdmin?: boolean; showItem: boolean }) {
  const w = useWork();
  const { run, isBusy, busy } = useBusy();
  const pending = busy;
  const [noteFor, setNoteFor] = useState<DepAction | null>(null);
  const [note, setNote] = useState("");
  const amProvider = !readOnly && ((d.providerId ?? d.requesterId) === me || isAdmin);
  const amRequester = !readOnly && (d.requesterId === me || isAdmin);
  const overdue = d.neededBy && d.status !== "resolved" && new Date(d.neededBy) < new Date();
  const lastNote = [...d.events].reverse().find((e) => e.note)?.note;

  const act = (a: DepAction, n?: string) =>
    run(a, async () => {
      const r = await dependencyAction(d.id, a, n);
      if (!r.ok) return void toast.error(r.error);
      toast.success({ acknowledge: "Acknowledged", deliver: "Marked delivered", resolve: "Resolved — unblocked", reject: "Sent back", withdraw: "Request withdrawn" }[a]);
      setNoteFor(null);
      setNote("");
    });

  return (
    <li className="space-y-2 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{d.requesterName}</span>
        <ArrowRight className="size-3.5 text-muted-foreground" />
        <span className="font-medium">{d.providerName}{!d.providerId && <span className="ml-1 text-xs text-muted-foreground">(external)</span>}</span>
        <Pill tone={STEP[d.status].tone} lead={STEP[d.status].lead} fx={STEP[d.status].fx} className="ml-auto">{DEP_LABEL[d.status]}</Pill>
      </div>
      <p className="text-sm">{d.description}</p>
      {lastNote && <p className="rounded bg-muted px-2 py-1 text-xs">“{lastNote}”</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {showItem && <button className="truncate underline-offset-2 hover:underline" onClick={() => w.openItem(d.workItemId)}>{d.itemTitle}</button>}
        <span>{timeAgo(d.createdAt)}</span>
        {d.neededBy && <span className={cn("flex items-center gap-1", overdue && "font-medium text-destructive")}><CalendarClock className="size-3" />by {fmtDate(d.neededBy, { day: "numeric", month: "short" })}</span>}
        {d.keepWorking && <span>working in parallel</span>}
      </div>

      {noteFor ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act(noteFor, note); }}>
          <Input autoFocus className="h-9" value={note} onChange={(e) => setNote(e.target.value)} placeholder={noteFor === "deliver" ? "What did you deliver?" : "What's still missing?"} />
          <Button className="h-9" disabled={!note.trim()} loading={pending}>Send</Button>
          <Button type="button" variant="ghost" className="h-9" onClick={() => setNoteFor(null)}>Cancel</Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {amProvider && d.status === "open" && <Button size="sm" variant="outline" loading={isBusy("acknowledge")} disabled={busy} onClick={() => act("acknowledge")}>Acknowledge</Button>}
          {amProvider && (d.status === "open" || d.status === "acknowledged") && <Button size="sm" disabled={busy} onClick={() => setNoteFor("deliver")}>Mark delivered</Button>}
          {!readOnly && isAdmin && d.providerId && !d.providerItemId && d.status !== "resolved" && <ConvertButton d={d} />}
          {d.providerItemId && <Button size="sm" variant="ghost" onClick={() => w.openItem(d.providerItemId!)}>Open task</Button>}
          {amRequester && (d.status === "open" || d.status === "acknowledged") && <Button size="sm" variant="ghost" loading={isBusy("withdraw")} disabled={busy} onClick={() => act("withdraw")}>Withdraw request</Button>}
          {amRequester && d.status === "delivered" && (
            <>
              <Button size="sm" className="bg-success text-success-foreground hover:bg-success/90" loading={isBusy("resolve")} disabled={busy} onClick={() => act("resolve")}>Got it — resolve</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setNoteFor("reject")}>Not yet</Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** DEP-6: turn a request that is really new work into a task for the provider. */
function ConvertButton({ d }: { d: DepRow }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(d.description.slice(0, 80));
  const [hours, setHours] = useState("");
  const [pending, start] = useTransition();
  const [sprints, setSprints] = useState<SprintRow[]>([]);
  const [schedule, setSchedule] = useState(() => initialSchedule([]));
  return (
    <>
      <Button size="sm" variant="ghost" loading={pending} onClick={() => start(async () => {
        const r = await sprintChoicesAction(d.projectId);
        if (!r.ok) return void toast.error(r.error);
        setSprints(r.data); setSchedule(initialSchedule(r.data)); setOpen(true);
      })}>Make it a task</Button>
      <ResponsiveDialog panel open={open} onOpenChange={setOpen} title="Convert to a task" description={`A task for ${d.providerName}. “${d.itemTitle}” will wait for it.`}>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await convertDependencyAction(d.id, { title, estimateHours: Number(hours), ...schedule });
            if (!r.ok) return void toast.error(r.error);
            toast.success("Task created");
            setOpen(false);
          });
        }}>
          <div className="space-y-2"><Label htmlFor={`cv-t-${d.id}`}>Title</Label><Input id={`cv-t-${d.id}`} className="h-10" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor={`cv-h-${d.id}`}>Estimate (hours)</Label><Input id={`cv-h-${d.id}`} type="number" step={0.25} min={0.25} className="h-10 w-28" value={hours} onChange={(e) => setHours(e.target.value)} /></div>
          <SprintFields sprints={sprints} value={schedule} onChange={setSchedule} />
          <Button className="h-11 w-full" disabled={!title.trim() || !hours || !schedule.sprintId} loading={pending}>Create task</Button>
        </form>
      </ResponsiveDialog>
    </>
  );
}
