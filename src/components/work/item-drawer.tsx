"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { isFinished } from "@/lib/domain/workflow";
import { useBusy } from "@/hooks/use-busy";
import { ORIGIN_LABEL } from "@/lib/domain/origin";
import { OriginTag } from "@/components/origin-tag";
import { usePathname, useSearchParams } from "next/navigation";
import { IssueSheet } from "./issue-sheet";
import { createIssueAction, issueAction, issueCommentAction } from "@/app/actions/issues";
import { issueCounts } from "@/lib/domain/issues";
import { toast } from "sonner";
import { CornerDownRight, ExternalLink, GitCommitHorizontal, Pencil, Plus, ShieldAlert, Clock, MessageSquare, CalendarClock, Link2, CheckCheck, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { TimeEntryDialog } from "./time-entry-dialog";
import { setBlockedByAction } from "@/app/actions/planning";
import { fixCommitLinkAction } from "@/app/actions/admin";
import { markReviewedAction } from "@/app/actions/time";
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
import { MissingHint } from "@/components/missing-hint";
import { DependencyList } from "./dependency-list";
import { useWork, ResponsiveDialog } from "./work-provider";
import { ItemFormDialog } from "@/components/projects/item-form";
import { getItemDetailAction, overrideStatusAction } from "@/app/actions/work";
import { addCommentAction, approveProposalAction, deleteCommentAction, editCommentAction, proposeSubtaskAction } from "@/app/actions/items";
import { commentTokens } from "@/lib/domain/comment-text";
import { formatDuration, formatSpan } from "@/lib/domain/time";
import { shortSha } from "@/lib/domain/commits";
import { STATUSES, STATUS_LABEL, type Status } from "@/lib/domain/workflow";
import { fmtDate, fmtDateTime, fmtTime, hoursLabel, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

type Detail = Extract<Awaited<ReturnType<typeof getItemDetailAction>>, { ok: true }>["data"];

export function ItemDrawer({ me }: { me: string }) {
  const params = useSearchParams();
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
    sp.delete("tab");
    sp.delete("new");
    window.history.pushState(null, "", sp.size ? `${pathname}?${sp}` : pathname);
  };

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && close()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 data-[side=right]:w-full sm:max-w-xl">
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

function DrawerIssues({ d, me, onDone, autoAdd }: { d: Detail; me: string; onDone: () => Promise<void>; autoAdd?: boolean }) {
  const { run, busy, isBusy } = useBusy();
  const key = ["create", ...d.issues.flatMap((i) => ["fix", "verify", "reopen", "notABug", "comment"].map((a) => `${a}:${i.id}`))].find(isBusy) ?? (busy ? "busy" : null);
  // BUG-12: keep the button busy until the list has reloaded, then toast — no "No issues logged" gap.
  const go = <T,>(k: string, fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, msg: string | ((data: T) => string)) =>
    new Promise<boolean>((resolve) =>
      run(k, async () => {
        const r = await fn();
        if (!r.ok) {
          toast.error(r.error);
          return resolve(false);
        }
        await onDone();
        toast.success(typeof msg === "function" ? msg(r.data) : msg);
        resolve(true);
      }),
    );
  return (
    <IssueSheet
      issues={d.issues}
      me={me}
      can={{ fixIssues: d.can.fixIssues, qaIssues: d.can.qaIssues, logIssue: d.can.logIssue }}
      busy={key}
      autoAdd={autoAdd}
      onCreate={(v) => go("create", () => createIssueAction(d.item.id, v), (n) => (d.item.status === "ready_for_prod" ? `Issue #${n} logged — task sent back to the developer` : `Issue #${n} logged`))}
      onAction={(id, a, c) => go(`${a}:${id}`, () => issueAction(id, a, c), { fix: "Marked fixed — QA will retest", verify: "Verified ✅", reopen: "Reopened", notABug: "Closed as not a bug" }[a])}
      onComment={(id, c) => go(`comment:${id}`, () => issueCommentAction(id, c), "Comment added")}
    />
  );
}

function DrawerBody({ d, me, reload }: { d: Detail; me: string; reload: () => Promise<void> }) {
  const sp = useSearchParams();
  const tab = sp.get("tab");
  const autoAddIssue = sp.get("new") === "issue";
  const issueTotals = issueCounts(d.issues.map((i) => i.status));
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
        <SheetTitle className="text-lg leading-snug [overflow-wrap:anywhere]">{item.title}</SheetTitle>
        <SheetDescription className="sr-only">Work item details</SheetDescription>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={item.status} />
          <PriorityBadge priority={item.priority} />
          {item.isProposed && <Badge variant="outline">Proposed — awaiting approval</Badge>}
          {!item.qaRequired && <Badge variant="outline">No QA</Badge>}
          <OriginTag origin={item.origin} requestedBy={item.requestedBy} />
          {d.can.admin && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setEdit(true)}><Pencil />Edit</Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground first-letter:uppercase">
          {item.type === "subtask" && "Task "}requested by <b className="font-medium text-foreground">{item.requestedBy}</b> · {fmtDateTime(item.requestedAt)} · {ORIGIN_LABEL[item.origin]}
        </p>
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
              <span className={cn(over && "font-medium text-destructive")}>{d.report.estimateMin && d.report.actualMin > 0 ? `${d.report.variancePct > 0 ? "+" : ""}${d.report.variancePct}%` : ""}</span>
            </div>
            <Progress value={pct} className={cn("h-2", over && "[&>div]:bg-destructive")} />
          </div>
        </div>

        {(d.plan || d.blockedBy.length > 0 || d.can.admin) && (
          <div className="space-y-2 rounded-lg border p-3 text-sm">
            {d.plan && !isFinished(item.status) && (
              <p className="flex flex-wrap items-center gap-2">
                <CalendarClock className="size-4 text-muted-foreground" />
                <span>Projected <b>{d.plan.start ? fmtDate(d.plan.start, { day: "numeric", month: "short" }) : "—"}</b> → <b>{d.plan.finish ? fmtDate(d.plan.finish, { day: "numeric", month: "short" }) : "—"}</b></span>
                <span className="text-muted-foreground">· {hoursLabel(d.plan.remainingHours)} left</span>
                {d.plan.overEstimate && <Badge variant="outline" className="text-destructive">Over estimate</Badge>}
              </p>
            )}
            {(d.blockedBy.length > 0 || d.can.admin) && (
              <div className="flex flex-wrap items-center gap-2">
                <Link2 className="size-4 text-muted-foreground" />
                <span className="text-muted-foreground">Waits for:</span>
                {d.blockedBy.map((b) => (
                  <button key={b.id} onClick={() => w.openItem(b.id)} className="rounded-md bg-muted px-2 py-0.5 text-xs hover:underline">
                    {b.title} {isFinished(b.status) ? "✓" : ""}
                  </button>
                ))}
                {!d.blockedBy.length && <span className="text-xs text-muted-foreground">nothing</span>}
                {d.can.admin && <BlockedByEditor d={d} onDone={reload} />}
              </div>
            )}
          </div>
        )}

        {item.description && <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{item.description}</p>}

        <DrawerTabs key={`${tab ?? ""}|${autoAddIssue}`} initial={tab ?? (issueTotals.total || ["in_qa", "qa_failed"].includes(item.status) ? "issues" : item.submissionCount ? "history" : item.type === "task" && (d.subtasks.length || d.can.admin) ? "subtasks" : "deps")}>
          {/* BUG-21: tabs wrap instead of clipping behind a nested scrollbar; Comments has a label. */}
          <TabsList className="h-auto w-full flex-wrap justify-start">
            {item.type === "task" && <TabsTrigger value="subtasks">Subtasks {d.subtasks.length > 0 && `(${d.subtasks.length})`}</TabsTrigger>}
            {!item.hasSubtasks && <TabsTrigger value="issues" className={cn(issueTotals.unresolved > 0 && "text-destructive")}>Issues {issueTotals.total > 0 && `(${issueTotals.unresolved ? `${issueTotals.unresolved} open` : issueTotals.total})`}</TabsTrigger>}
            <TabsTrigger value="history">QA history {item.submissionCount > 0 && `(${item.submissionCount})`}</TabsTrigger>
            <TabsTrigger value="deps">Needs {openDeps > 0 && `(${openDeps})`}</TabsTrigger>
            <TabsTrigger value="time">Time</TabsTrigger>
            <TabsTrigger value="comments"><MessageSquare className="size-3.5" />Comments {d.comments.length > 0 && `(${d.comments.length})`}</TabsTrigger>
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

          {!item.hasSubtasks && (
            <TabsContent value="issues" className="pt-3"><DrawerIssues d={d} me={me} onDone={reload} autoAdd={autoAddIssue} /></TabsContent>
          )}
          <TabsContent value="history" className="pt-3"><SubmissionHistory d={d} name={name} onDone={reload} /></TabsContent>

          <TabsContent value="deps" className="space-y-3 pt-3">
            <DependencyList deps={d.dependencies} me={me} isAdmin={d.can.admin} showItem={false} empty="No dependencies on this item." />
          </TabsContent>

          <TabsContent value="time" className="pt-3"><TimeTab d={d} name={name} me={me} onDone={reload} /></TabsContent>

          <TabsContent value="comments" className="pt-3"><Comments d={d} name={name} me={me} onDone={reload} /></TabsContent>
        </DrawerTabs>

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

      {edit && <ItemFormDialog open onOpenChange={(o) => { setEdit(o); if (!o) reload(); }} projectId={item.projectId} members={d.members} initial={item} lockEstimate={d.projectStatus === "active" && !item.isProposed && item.type === "task"} requesters={d.requesters} adminName={d.adminName} projectStatus={d.projectStatus} isSubtask={item.type === "subtask"} />}
      {addSub && <ItemFormDialog open onOpenChange={(o) => { setAddSub(o); if (!o) reload(); }} projectId={item.projectId} parentId={item.id} parentTitle={item.title} members={d.members} initial={{ assigneeId: item.assigneeId, qaRequired: item.qaRequired, priority: item.priority }} requesters={d.requesters} adminName={d.adminName} projectStatus={d.projectStatus} isSubtask />}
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
function SubmissionHistory({ d, name, onDone }: { d: Detail; name: (id: string | null) => string; onDone: () => void }) {
  const [fix, setFix] = useState<{ subId: string; index: number; url: string } | null>(null);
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
                {s.commits.map((c, ci) => (
                  <li key={c.commitId} className="flex items-start">
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="group flex items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted">
                      <GitCommitHorizontal className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="font-mono text-xs text-primary group-hover:underline">{shortSha(c.commitId)}</span>{" "}
                        <span>“{c.description}”</span>
                        <span className="block truncate text-xs text-muted-foreground">{c.provider === "github" ? "GitHub" : "GitLab"} · {c.repo}</span>
                      </span>
                      <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    </a>
                    {d.can.admin && (
                      <Button variant="ghost" size="icon-xs" className="mt-1" aria-label="Fix this commit link" onClick={() => setFix({ subId: s.id, index: ci, url: c.url })}><Pencil /></Button>
                    )}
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
      {fix && <FixLinkDialog fix={fix} onClose={() => setFix(null)} onDone={onDone} />}
    </ol>
  );
}

/** SUB-8: admin fixes a wrongly pasted link (audited). */
function FixLinkDialog({ fix, onClose, onDone }: { fix: { subId: string; index: number; url: string }; onClose: () => void; onDone: () => void }) {
  const [url, setUrl] = useState(fix.url);
  const [pending, start] = useTransition();
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title="Fix commit link" description="The original link is kept in the audit log.">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await fixCommitLinkAction(fix.subId, fix.index, url);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Link fixed");
          onClose();
          onDone();
        });
      }}>
        <Input className="h-10 font-mono text-xs" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Commit link" />
        <Button className="h-11 w-full" disabled={url === fix.url} loading={pending}>Save link</Button>
      </form>
    </ResponsiveDialog>
  );
}

/** TSK-6: planning order — this item can't start until these are Done. */
function BlockedByEditor({ d, onDone }: { d: Detail; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string[]>(d.blockedBy.map((b) => b.id));
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="ghost" size="xs" onClick={() => setOpen(true)}><Pencil />Edit</Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen} title="Can’t start until…" description="Used for planning order. The timeline won’t start this item before these finish.">
        <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border p-2">
          {d.projectItems.map((x) => (
            <Label key={x.id} className={cn("flex items-center gap-2 rounded-md p-2 font-normal hover:bg-muted", x.isSubtask && "pl-6")}>
              <Checkbox checked={sel.includes(x.id)} onCheckedChange={(c) => setSel(c ? [...sel, x.id] : sel.filter((y) => y !== x.id))} />
              <span className="truncate">{x.title}</span>
            </Label>
          ))}
          {!d.projectItems.length && <p className="p-3 text-sm text-muted-foreground">No other items in this project.</p>}
        </div>
        <Button className="mt-3 h-11 w-full" loading={pending} onClick={() => start(async () => {
          const r = await setBlockedByAction(d.item.id, sel);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Saved");
          setOpen(false);
          onDone();
        })}>Save</Button>
      </ResponsiveDialog>
    </>
  );
}

/** RPT-4: per-task time report. */
function TimeTab({ d, name, me, onDone }: { d: Detail; name: (id: string | null) => string; me: string; onDone: () => void }) {
  const r = d.report;
  const [dlg, setDlg] = useState<{ kind: "correct" | "edit"; logId: string; startedAt: string; endedAt: string } | null>(null);
  const { run, isBusy, busy } = useBusy();
  const [manual, setManual] = useState(false);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[["Dev", r.devMin], ["Rework", r.reworkMin], ["QA", r.qaMin]].map(([l, m]) => (
          <div key={l as string} className="rounded-lg border p-2"><p className="text-xs text-muted-foreground">{l}</p><p className="font-semibold">{formatDuration(m as number)}</p></div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Est {hoursLabel(d.item.estimateHours)} · Actual {formatDuration(r.actualMin)}
        {r.estimateMin > 0 && r.actualMin > 0 && ` · ${r.variancePct > 0 ? "+" : ""}${r.variancePct}%`}
        {r.calendarDays > 0 && ` · over ${r.calendarDays} day${r.calendarDays > 1 ? "s" : ""}`}
      </p>
      {d.pendingTime.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-dashed p-2 text-sm" aria-label="Waiting for approval">
          {d.pendingTime.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-warning-foreground dark:text-warning">Waiting for approval</Badge>
              <span>{p.kind === "manual" ? "Manual time" : "Correction"} · {fmtDateTime(p.startedAt)}{p.endedAt ? ` – ${fmtTime(p.endedAt)}` : ""}</span>
              <span className="text-xs text-muted-foreground">{name(p.userId)}{p.reason ? ` · “${p.reason}”` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      <ul className="divide-y rounded-lg border text-sm">
        {d.segments.map((s) => (
          <li key={s.id} className="flex items-center gap-2 px-3 py-2">
            <Clock className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block">{fmtDateTime(s.startedAt)} – {s.endedAt ? fmtTime(s.endedAt) : "now"}</span>
              <span className="text-xs text-muted-foreground">{name(s.userId)} · {s.kind}{s.pauseReason ? ` · ${s.pauseReason}` : ""}{s.source === "manual" ? " · manual" : ""}</span>
            </span>
            {s.needsReview && <Badge variant="outline" className="text-warning-foreground dark:text-warning"><ShieldAlert />Review</Badge>}
            <span className="font-medium tabular-nums">{s.endedAt ? formatSpan(s.durationMin, s.startedAt, s.endedAt) : "running"}</span>
            {s.endedAt && d.can.admin && (
              <>
                <Button variant="ghost" size="icon-xs" aria-label="Edit time entry" onClick={() => setDlg({ kind: "edit", logId: s.id, startedAt: s.startedAt, endedAt: s.endedAt! })}><Pencil /></Button>
                {s.needsReview && <Button variant="ghost" size="icon-xs" aria-label="Mark reviewed" disabled={busy} loading={isBusy(s.id)} onClick={() => run(s.id, async () => { const x = await markReviewedAction(s.id); if (!x.ok) toast.error(x.error); else onDone(); })}><CheckCheck /></Button>}
              </>
            )}
            {s.endedAt && !d.can.admin && s.userId === me && (
              <Button variant="ghost" size="xs" onClick={() => setDlg({ kind: "correct", logId: s.id, startedAt: s.startedAt, endedAt: s.endedAt! })}>Correct</Button>
            )}
          </li>
        ))}
        {!d.segments.length && <li className="px-3 py-6 text-center text-muted-foreground">No time logged yet.</li>}
      </ul>
      {d.can.work && (
        <Button variant="outline" className="w-full" onClick={() => setManual(true)}>
          <Plus />Add time manually
        </Button>
      )}
      {manual && <TimeEntryDialog mode={{ kind: "manual", items: [{ id: d.item.id, title: d.item.title }], itemId: d.item.id }} onClose={() => setManual(false)} onDone={onDone} />}
      {dlg && <TimeEntryDialog mode={dlg} onClose={() => setDlg(null)} onDone={onDone} />}
    </div>
  );
}

function Comments({ d, name, me, onDone }: { d: Detail; name: (id: string | null) => string; me: string; onDone: () => void }) {
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await addCommentAction(d.item.id, body);
      if (!r.ok) return void toast.error(r.error);
      setBody("");
      onDone();
    });
  // BUG-53: mentions highlighted, links clickable, and the author can edit / delete.
  const render = (text: string) =>
    commentTokens(text, d.users.map((u) => u.username)).map((t, i) =>
      t.kind === "mention" ? <span key={i} className="rounded bg-primary/10 px-1 font-medium text-primary">{t.text}</span>
      : t.kind === "link" ? <a key={i} href={t.text} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2 [overflow-wrap:anywhere]">{t.text}</a>
      : <span key={i}>{t.text}</span>,
    );
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const saveEdit = () =>
    start(async () => {
      if (!editing) return;
      const r = await editCommentAction(editing.id, editing.body);
      if (!r.ok) return void toast.error(r.error);
      setEditing(null);
      toast.success("Comment updated");
      onDone();
    });
  const remove = (id: string) =>
    start(async () => {
      if (!window.confirm("Delete this comment?")) return;
      const r = await deleteCommentAction(id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Comment deleted");
      onDone();
    });
  return (
    <div className="space-y-3">
      {d.comments.map((c) => (
        <div key={c.id} className="rounded-lg border p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1 truncate"><span className="font-medium text-foreground">{name(c.authorId)}</span> · {timeAgo(c.createdAt)}{c.editedAt ? " · edited" : ""}</span>
            {c.authorId === me && editing?.id !== c.id && <Button variant="ghost" size="icon-xs" aria-label="Edit comment" onClick={() => setEditing({ id: c.id, body: c.body })}><Pencil /></Button>}
            {(c.authorId === me || d.can.admin) && editing?.id !== c.id && <Button variant="ghost" size="icon-xs" aria-label="Delete comment" disabled={pending} onClick={() => remove(c.id)}><Trash2 /></Button>}
          </div>
          {editing?.id === c.id ? (
            <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); if (editing.body.trim()) saveEdit(); }}>
              <Textarea rows={2} aria-label="Edit comment" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                <Button size="sm" disabled={!editing.body.trim()} loading={pending}>Save</Button>
              </div>
            </form>
          ) : (
            <p className="mt-1 whitespace-pre-wrap break-words text-sm">{render(c.body)}</p>
          )}
        </div>
      ))}
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send(); }}>
        <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a comment… use @username to mention someone" />
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground">{d.members.slice(0, 4).map((m) => `@${m.username}`).join(" ")}</p>
          <Button size="sm" disabled={!body.trim()} loading={pending}>Comment</Button>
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
          <Button className="h-11 w-full" disabled={!title.trim()} loading={pending}>Send proposal</Button>
        </form>
      </ResponsiveDialog>
    </>
  );
}

function ApproveProposal({ itemId, onDone }: { itemId: string; onDone: () => void }) {
  const [hours, setHours] = useState("");
  const { run, isBusy, busy } = useBusy();
  const go = (approve: boolean) =>
    run(approve ? "yes" : "no", async () => {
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
      <Button size="sm" className="h-9" disabled={!hours || busy} loading={isBusy("yes")} onClick={() => go(true)}>Approve</Button>
      <Button size="sm" variant="ghost" className="h-9" disabled={busy} loading={isBusy("no")} onClick={() => go(false)}>Reject</Button>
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
          <SelectTrigger className="h-9 w-40" aria-label="New status"><SelectValue /></SelectTrigger>
          <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent>
        </Select>
        <Input className="h-9 min-w-40 flex-1" placeholder="Reason (required, audited)" aria-label="Reason" aria-required="true" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button size="sm" className="h-9" disabled={!reason.trim() || status === current} loading={pending}>Apply</Button>
        <div className="w-full"><MissingHint missing={[status === current && "a different status", !reason.trim() && "a reason"]} /></div>
      </form>
    </details>
  );
}

/** BUG-11: re-mounted when ?tab= changes, so "Log issue" / links really switch the tab. */
function DrawerTabs({ initial, children }: { initial: string; children: React.ReactNode }) {
  const [value, setValue] = useState(initial);
  return <Tabs value={value} onValueChange={setValue}>{children}</Tabs>;
}
