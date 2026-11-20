"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { CornerDownRight, ExternalLink, GitCommitHorizontal, Pencil, Plus, ShieldAlert, Clock, MessageSquare } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge, PriorityBadge } from "@/components/badges";
import { ItemActions } from "./item-actions";
import { DependencyList } from "./dependency-list";
import { useWork, ResponsiveDialog } from "./work-provider";
import { ItemFormDialog } from "@/components/projects/item-form";
import { getItemDetailAction, overrideStatusAction } from "@/app/actions/work";
import { addCommentAction, approveProposalAction, proposeSubtaskAction } from "@/app/actions/items";
import { formatDuration } from "@/lib/domain/time";
import { shortSha } from "@/lib/domain/commits";
import { STATUSES, STATUS_LABEL, type Status } from "@/lib/domain/workflow";
import { fmtDateTime, fmtTime, hoursLabel, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

type Detail = Extract<Awaited<ReturnType<typeof getItemDetailAction>>, { ok: true }>["data"];

export function ItemDrawer({ me }: { me: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const id = params.get("item");
  const w = useWork();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const r = await getItemDetailAction(id);
    if (r.ok) { setDetail(r.data); setError(null); } else setError(r.error);
  }, [id]);

  useEffect(() => {
    setDetail(null);
    load();
  }, [load]);
  useEffect(() => {
    if (w.version) load();
  }, [w.version, load]);

  const close = () => {
    const sp = new URLSearchParams(params.toString());
    sp.delete("item");
    router.push(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false });
  };

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && close()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {error ? (
          <div className="p-6"><SheetTitle>Can’t open this item</SheetTitle><p className="mt-2 text-sm text-muted-foreground">{error}</p></div>
        ) : !detail || detail.item.id !== id ? (
          <div className="space-y-4 p-6"><SheetTitle className="sr-only">Loading</SheetTitle><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-24 w-full" /></div>
        ) : (
          <DrawerBody d={detail} me={me} reload={load} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({ d, me, reload }: { d: Detail; me: string; reload: () => void }) {
  const w = useWork();
  const { item } = d;
  const [edit, setEdit] = useState(false);
  const [addSub, setAddSub] = useState(false);
  const name = (id: string | null) => d.users.find((u) => u.id === id)?.name ?? "—";
  const assignee = name(item.assigneeId);
  const actual = d.report.actualMin;
  const pct = item.estimateHours ? Math.min(100, Math.round((actual / (item.estimateHours * 60)) * 100)) : 0;
  const over = d.report.estimateMin > 0 && actual > d.report.estimateMin;
  const openDeps = d.dependencies.filter((x) => x.status !== "resolved").length;

  return (
    <>
      <SheetHeader className="space-y-2 border-b p-5 pr-12">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground/70">{item.projectCode}</span>
          {item.parentId && (
            <button className="flex items-center gap-1 hover:underline" onClick={() => w.openItem(item.parentId!)}><CornerDownRight className="size-3" />{item.parentTitle}</button>
          )}
          <span className="capitalize">· {item.type}</span>
        </div>
        <SheetTitle className="text-lg leading-snug">{item.title}</SheetTitle>
        <SheetDescription className="sr-only">Work item details</SheetDescription>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={item.status} />
          <PriorityBadge priority={item.priority} />
          {item.isProposed && <Badge variant="outline">Proposed — awaiting approval</Badge>}
          {!item.qaRequired && <Badge variant="outline">No QA</Badge>}
          {d.can.admin && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setEdit(true)}><Pencil />Edit</Button>
          )}
        </div>
      </SheetHeader>

      <div className="space-y-5 p-5">
        <ItemActions item={item} can={d.can} size="lg" />
        {item.isProposed && d.can.admin && <ApproveProposal itemId={item.id} onDone={reload} />}

        <div className="grid grid-cols-2 gap-3 text-sm">
          <Stat label="Assignee" value={assignee} />
          <Stat label="Estimate" value={item.hasSubtasks ? `${hoursLabel(d.subtasks.reduce((s, x) => s + x.estimateHours, 0))} (subtasks)` : hoursLabel(item.estimateHours)} />
          <div className="col-span-2 space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Actual {formatDuration(actual)}{d.report.reworkMin > 0 && ` · rework ${formatDuration(d.report.reworkMin)}`}</span>
              <span className={cn(over && "font-medium text-destructive")}>{d.report.estimateMin ? `${d.report.variancePct > 0 ? "+" : ""}${d.report.variancePct}%` : ""}</span>
            </div>
            <Progress value={pct} className={cn("h-2", over && "[&>div]:bg-destructive")} />
          </div>
        </div>

        {item.description && <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{item.description}</p>}

        <Tabs defaultValue={item.submissionCount ? "history" : item.type === "task" && (d.subtasks.length || d.can.admin) ? "subtasks" : "deps"}>
          <TabsList className="w-full overflow-x-auto">
            {item.type === "task" && <TabsTrigger value="subtasks">Subtasks {d.subtasks.length > 0 && `(${d.subtasks.length})`}</TabsTrigger>}
            <TabsTrigger value="history">QA history {item.submissionCount > 0 && `(${item.submissionCount})`}</TabsTrigger>
            <TabsTrigger value="deps">Needs {openDeps > 0 && `(${openDeps})`}</TabsTrigger>
            <TabsTrigger value="time">Time</TabsTrigger>
            <TabsTrigger value="comments"><MessageSquare className="size-3.5" />{d.comments.length || ""}</TabsTrigger>
          </TabsList>

          {item.type === "task" && (
            <TabsContent value="subtasks" className="space-y-2 pt-3">
              {d.subtasks.map((s) => (
                <button key={s.id} onClick={() => w.openItem(s.id)} className="flex w-full items-center gap-3 rounded-lg border p-3 text-left hover:bg-muted/50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.title}</span>
                    <span className="text-xs text-muted-foreground">{name(s.assigneeId)} · {hoursLabel(s.estimateHours)}{s.isProposed && " · proposed"}</span>
                  </span>
                  <StatusBadge status={s.status} />
                </button>
              ))}
              {!d.subtasks.length && <p className="py-4 text-center text-sm text-muted-foreground">No subtasks.</p>}
              {d.can.admin && <Button variant="outline" className="w-full" onClick={() => setAddSub(true)}><Plus />Add subtask</Button>}
              {d.can.propose && <ProposeSubtask parentId={item.id} onDone={reload} />}
            </TabsContent>
          )}

          <TabsContent value="history" className="pt-3"><SubmissionHistory d={d} name={name} /></TabsContent>

          <TabsContent value="deps" className="space-y-3 pt-3">
            <DependencyList deps={d.dependencies} me={me} isAdmin={d.can.admin} showItem={false} empty="No dependencies on this item." />
          </TabsContent>

          <TabsContent value="time" className="pt-3"><TimeTab d={d} name={name} /></TabsContent>

          <TabsContent value="comments" className="pt-3"><Comments d={d} name={name} onDone={reload} /></TabsContent>
        </Tabs>

        {d.can.admin && <OverrideStatus itemId={item.id} current={item.status} onDone={reload} />}

        <details className="group rounded-lg border">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Activity</summary>
          <ul className="space-y-2 px-3 pb-3 text-sm">
            {d.activity.map((a) => (
              <li key={a.id} className="flex gap-2"><span className="font-medium">{name(a.actorId)}</span><span className="flex-1 text-muted-foreground">{a.text}</span><span className="shrink-0 text-xs text-muted-foreground">{timeAgo(a.createdAt)}</span></li>
            ))}
            {!d.activity.length && <li className="text-muted-foreground">No activity yet.</li>}
          </ul>
        </details>
      </div>

      {edit && <ItemFormDialog open onOpenChange={(o) => { setEdit(o); if (!o) reload(); }} projectId={item.projectId} members={d.members} initial={item} />}
      {addSub && <ItemFormDialog open onOpenChange={(o) => { setAddSub(o); if (!o) reload(); }} projectId={item.projectId} parentId={item.id} parentTitle={item.title} members={d.members} initial={{ assigneeId: item.assigneeId, qaRequired: item.qaRequired, priority: item.priority }} />}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="truncate font-medium">{value}</p>
    </div>
  );
}

const QA_RESULT = {
  pass: { label: "QA ✅ Passed", cls: "bg-success/15 text-success" },
  fail: { label: "QA ❌ Failed", cls: "bg-destructive/10 text-destructive" },
  pending: { label: "Waiting for QA", cls: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  not_required: { label: "QA not required", cls: "bg-muted text-muted-foreground" },
} as const;

/** SUB-9: newest first, with clickable commit links and the QA said X → fixed by Y story. */
function SubmissionHistory({ d, name }: { d: Detail; name: (id: string | null) => string }) {
  if (!d.submissions.length) return <p className="py-6 text-center text-sm text-muted-foreground">Nothing submitted yet. Use <b>Mark complete</b> when your code is pushed.</p>;
  return (
    <ol className="relative space-y-4 border-l pl-5">
      {d.submissions.map((s) => {
        const qa = QA_RESULT[s.qa.result];
        return (
          <li key={s.id} className="relative">
            <span className={cn("absolute -left-[27px] top-1 flex size-3 rounded-full ring-4 ring-background", s.qa.result === "pass" ? "bg-success" : s.qa.result === "fail" ? "bg-destructive" : "bg-muted-foreground/40")} />
            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">#{s.number}</span>
                <span className="text-muted-foreground">{fmtDateTime(s.submittedAt)} · {name(s.developerId)} · {hoursLabel(s.devHoursSinceLast)}</span>
                <Badge className={cn("ml-auto border-0", qa.cls)}>{qa.label}</Badge>
              </div>
              {s.fixDescription && <p className="text-sm"><span className="font-medium">Fix:</span> {s.fixDescription}</p>}
              <ul className="space-y-1">
                {s.commits.map((c) => (
                  <li key={c.commitId}>
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="group flex items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted">
                      <GitCommitHorizontal className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="font-mono text-xs text-primary group-hover:underline">{shortSha(c.commitId)}</span>{" "}
                        <span>“{c.description}”</span>
                        <span className="block truncate text-xs text-muted-foreground">{c.provider === "github" ? "GitHub" : "GitLab"} · {c.repo}</span>
                      </span>
                      <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
              {s.note && <p className="text-xs text-muted-foreground">Note: {s.note}</p>}
              {s.qa.result === "fail" && s.qa.reason && (
                <p className="rounded-md bg-destructive/5 p-2 text-sm"><span className="font-medium text-destructive">QA said:</span> “{s.qa.reason}” <span className="text-xs text-muted-foreground">— {name(s.qa.userId)}{s.qa.qaHours ? `, ${hoursLabel(s.qa.qaHours)}` : ""}</span></p>
              )}
              {s.qa.result === "pass" && <p className="text-xs text-muted-foreground">Passed by {name(s.qa.userId)}{s.qa.at && ` · ${fmtDateTime(s.qa.at)}`}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** RPT-4: per-task time report. */
function TimeTab({ d, name }: { d: Detail; name: (id: string | null) => string }) {
  const r = d.report;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[["Dev", r.devMin], ["Rework", r.reworkMin], ["QA", r.qaMin]].map(([l, m]) => (
          <div key={l as string} className="rounded-lg border p-2"><p className="text-xs text-muted-foreground">{l}</p><p className="font-semibold">{formatDuration(m as number)}</p></div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Est {hoursLabel(d.item.estimateHours)} · Actual {formatDuration(r.actualMin)}
        {r.estimateMin > 0 && ` · ${r.variancePct > 0 ? "+" : ""}${r.variancePct}%`}
        {r.calendarDays > 0 && ` · over ${r.calendarDays} day${r.calendarDays > 1 ? "s" : ""}`}
      </p>
      <ul className="divide-y rounded-lg border text-sm">
        {d.segments.map((s) => (
          <li key={s.id} className="flex items-center gap-2 px-3 py-2">
            <Clock className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block">{fmtDateTime(s.startedAt)} – {s.endedAt ? fmtTime(s.endedAt) : "now"}</span>
              <span className="text-xs text-muted-foreground">{name(s.userId)} · {s.kind}{s.pauseReason ? ` · ${s.pauseReason}` : ""}{s.source === "manual" ? " · manual" : ""}</span>
            </span>
            {s.needsReview && <Badge variant="outline" className="text-warning-foreground dark:text-warning"><ShieldAlert />Review</Badge>}
            <span className="font-medium tabular-nums">{s.endedAt ? formatDuration(s.durationMin) : "running"}</span>
          </li>
        ))}
        {!d.segments.length && <li className="px-3 py-6 text-center text-muted-foreground">No time logged yet.</li>}
      </ul>
    </div>
  );
}

function Comments({ d, name, onDone }: { d: Detail; name: (id: string | null) => string; onDone: () => void }) {
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await addCommentAction(d.item.id, body);
      if (!r.ok) return void toast.error(r.error);
      setBody("");
      onDone();
    });
  const render = (text: string) =>
    text.split(/(@[\w.-]+)/g).map((part, i) =>
      part.startsWith("@") && d.users.some((u) => `@${u.username}`.toLowerCase() === part.toLowerCase()) ? <span key={i} className="rounded bg-primary/10 px-1 font-medium text-primary">{part}</span> : part,
    );
  return (
    <div className="space-y-3">
      {d.comments.map((c) => (
        <div key={c.id} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{name(c.authorId)}</span> · {timeAgo(c.createdAt)}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{render(c.body)}</p>
        </div>
      ))}
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send(); }}>
        <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a comment… use @username to mention someone" />
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground">{d.members.slice(0, 4).map((m) => `@${m.username}`).join(" ")}</p>
          <Button size="sm" disabled={pending || !body.trim()}>Comment</Button>
        </div>
      </form>
    </div>
  );
}

function ProposeSubtask({ parentId, onDone }: { parentId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}><Plus />Propose a subtask</Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen} title="Propose a subtask" description="Found extra work? The admin will approve it and set the estimate.">
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await proposeSubtaskAction(parentId, { title, description });
            if (!r.ok) return void toast.error(r.error);
            toast.success("Proposed — waiting for approval");
            setOpen(false); setTitle(""); setDescription(""); onDone();
          });
        }}>
          <Input className="h-10" autoFocus placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textarea rows={3} placeholder="What's the extra work?" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Button className="h-11 w-full" disabled={pending || !title.trim()}>Send proposal</Button>
        </form>
      </ResponsiveDialog>
    </>
  );
}

function ApproveProposal({ itemId, onDone }: { itemId: string; onDone: () => void }) {
  const [hours, setHours] = useState("");
  const [pending, start] = useTransition();
  const go = (approve: boolean) =>
    start(async () => {
      const r = await approveProposalAction(itemId, Number(hours), approve);
      if (!r.ok) return void toast.error(r.error);
      toast.success(approve ? "Approved" : "Rejected");
      onDone();
    });
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
      <div className="space-y-1">
        <Label htmlFor="ap-h" className="text-xs">Estimate (h)</Label>
        <Input id="ap-h" type="number" step={0.25} min={0.25} className="h-9 w-24" value={hours} onChange={(e) => setHours(e.target.value)} />
      </div>
      <Button size="sm" className="h-9" disabled={pending || !hours} onClick={() => go(true)}>Approve</Button>
      <Button size="sm" variant="ghost" className="h-9" disabled={pending} onClick={() => go(false)}>Reject</Button>
    </div>
  );
}

function OverrideStatus({ itemId, current, onDone }: { itemId: string; current: Status; onDone: () => void }) {
  const [status, setStatus] = useState<Status>(current);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <details className="rounded-lg border">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Admin: override status</summary>
      <form className="flex flex-wrap gap-2 px-3 pb-3" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await overrideStatusAction(itemId, status, reason);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Status changed");
          setReason(""); onDone();
        });
      }}>
        <Select value={status} onValueChange={(v) => setStatus(v as Status)}>
          <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent>
        </Select>
        <Input className="h-9 min-w-40 flex-1" placeholder="Reason (audited)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button size="sm" className="h-9" disabled={pending || !reason.trim() || status === current}>Apply</Button>
      </form>
    </details>
  );
}
