"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { isFinished } from "@/lib/domain/workflow";
import { useBusy } from "@/hooks/use-busy";
import { ORIGIN_LABEL } from "@/lib/domain/origin";
import { OriginTag } from "@/components/origin-tag";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IssueSheet } from "./issue-sheet";
import { createIssueAction, issueAction, issueCommentAction } from "@/app/actions/issues";
import { issueCounts } from "@/lib/domain/issues";
import { toast } from "sonner";
import { ChevronRight, ExternalLink, GitBranch, GitCommitHorizontal, Pencil, Plus, ShieldAlert, Clock, MessageSquare, CalendarClock, Link2, CheckCheck, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { TimeEntryDialog } from "./time-entry-dialog";
import { setBlockedByAction } from "@/app/actions/planning";
import { fixCommitLinkAction } from "@/app/actions/admin";
import { markReviewedAction } from "@/app/actions/time";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge, PriorityBadge } from "@/components/badges";
import { ItemActions } from "./item-actions";
import { MissingHint } from "@/components/missing-hint";
import { DependencyList } from "./dependency-list";
import { useWork, ResponsiveDialog, BranchDialog } from "./work-provider";
import { Liquid, type GlyphKind, type Motion, type Tone } from "@/components/marks";
import { ItemFormDialog } from "@/components/projects/item-form";
import { getItemDetailAction, overrideStatusAction, setBranchAction } from "@/app/actions/work";
import { addCommentAction, deleteCommentAction, editCommentAction } from "@/app/actions/items";
import { ItemDatesButton } from "@/components/projects/item-dates";
import { commentTokens } from "@/lib/domain/comment-text";
import { formatDuration, formatSpan } from "@/lib/domain/time";
import { shortSha } from "@/lib/domain/commits";
import { STATUSES, STATUS_LABEL, type Status } from "@/lib/domain/workflow";
import { fmtDate, fmtDateTime, fmtTime, hoursLabel, timeAgo } from "@/lib/format";
import { ShareBloom } from "@/components/liquid-glass/share-bloom";
import { cn } from "@/lib/utils";
import { SprintBadge } from "@/components/sprint-badge";
import { ProposalForm, ProposalReview } from "./proposal-forms";
import { sprintPhases, type SprintAllocation } from "@/lib/domain/sprints";
import { DeleteControl } from "@/components/projects/delete-control";

type Detail = Extract<Awaited<ReturnType<typeof getItemDetailAction>>, { ok: true }>["data"];

/** The full item page (/items/[id]). Starts from server data; reloads after work actions. */
export function ItemPage({ initial, me }: { initial: Detail; me: string }) {
  const w = useWork();
  const [detail, setDetail] = useState<Detail>(initial);
  useEffect(() => setDetail(initial), [initial]);

  const load = useCallback(async () => {
    const r = await getItemDetailAction(initial.item.id);
    if (r.ok) setDetail(r.data);
    else toast.error(r.error);
  }, [initial.item.id]);
  useEffect(() => {
    if (w.version) load();
  }, [w.version, load]);

  return <ItemBody d={detail} me={me} reload={load} />;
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
      readOnly={d.can.readOnly}
      me={me}
      can={{ fixIssues: d.can.fixIssues, qaIssues: d.can.qaIssues, logIssue: d.can.logIssue }}
      busy={key}
      autoAdd={autoAdd}
      onCreate={(v) => go("create", () => createIssueAction(d.item.id, v), (n) => (isFinished(d.item.status) ? `Issue #${n} logged — task sent back to the developer` : `Issue #${n} logged`))}
      onAction={(id, action, comment) => go(`${action}:${id}`, () => issueAction(id, action, comment), (result) => ({
        fix: "Issue sent to QA for retest",
        verify: result.passed ? "Done — task is Ready for prod ✅" : "Done ✅",
        reopen: "Reopened and sent back to the developer",
        notABug: "Closed as not a bug",
      })[action])}
      onComment={(id, c) => go(`comment:${id}`, () => issueCommentAction(id, c), "Comment added")}
    />
  );
}

function ItemBody({ d, me, reload }: { d: Detail; me: string; reload: () => Promise<void> }) {
  const sp = useSearchParams();
  const tab = sp.get("tab");
  const autoAddIssue = sp.get("new") === "issue";
  const issueTotals = issueCounts(d.issues.map((i) => i.status));
  const w = useWork();
  const { item } = d;
  const sprint = d.sprints.find((s) => s.id === item.sprintId);
  const phases = sprint ? sprintPhases(sprint.workingDates, sprint) : null;
  const [edit, setEdit] = useState(false);
  const [addSub, setAddSub] = useState(false);
  const name = (id: string | null) => d.users.find((u) => u.id === id)?.name ?? "—";
  const assignee = name(item.assigneeId);
  const actual = d.report.actualMin;
  const estimateHours = item.hasSubtasks ? d.subtasks.reduce((s, x) => s + x.estimateHours, 0) : item.estimateHours;
  const pct = estimateHours ? Math.min(100, Math.round((actual / (estimateHours * 60)) * 100)) : 0;
  const over = d.report.estimateMin > 0 && actual > d.report.estimateMin;
  const openDeps = d.dependencies.filter((x) => x.status !== "resolved").length;
  const defaultTab = tab ?? (issueTotals.total || ["in_qa", "qa_failed"].includes(item.status) ? "issues" : item.submissionCount ? "history" : item.type === "task" && (d.subtasks.length || d.can.admin) ? "subtasks" : "deps");

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link href="/projects" className="hover:text-foreground hover:underline">Projects</Link>
        <ChevronRight className="size-3.5" />
        <Link href={`/projects/${item.projectId}`} className="max-w-[16rem] truncate hover:text-foreground hover:underline"><span className="font-semibold text-foreground/70">{item.projectCode}</span> {item.projectName}</Link>
        {sprint && <><ChevronRight className="size-3.5" /><Link href={`/projects/${item.projectId}?sprint=${sprint.id}`} className="hover:underline">{sprint.name}</Link></>}
        {item.parentId && (
          <>
            <ChevronRight className="size-3.5" />
            {item.parentAccessible === false ? <span className="max-w-[16rem] truncate">{item.parentTitle}</span> : <button className="max-w-[16rem] truncate hover:text-foreground hover:underline" onClick={() => w.openItem(item.parentId!)}>{item.parentTitle}</button>}
          </>
        )}
      </nav>

      {/* Header */}
      <header className="space-y-3 border-b pb-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.type}</p>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{item.title}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={item.status} />
              <SprintBadge name={item.sprintName} />
              <PriorityBadge priority={item.priority} />
              {item.isProposed && <Badge variant="outline">Proposed — awaiting approval</Badge>}
              {!item.qaRequired && <Badge variant="outline">No QA</Badge>}
              <OriginTag origin={item.origin} requestedBy={item.requestedBy} />
            </div>
            {item.requestedBy && <p className="text-sm text-muted-foreground first-letter:uppercase">
              {item.type === "subtask" && "Task "}requested by <b className="font-medium text-foreground">{item.requestedBy}</b> · {fmtDateTime(item.requestedAt)} · {ORIGIN_LABEL[item.origin]}
            </p>}
          </div>
          <div className="flex flex-wrap gap-2 lg:shrink-0">
            <ShareBloom path={`/items/${item.id}`} title={`${item.projectCode} · ${item.title}`} summary={`${item.projectCode} · ${item.title} (${STATUS_LABEL[item.status as Status]})`} />
            {d.can.admin && <Button variant="outline" size="sm" onClick={() => setEdit(true)}><Pencil />Edit</Button>}
            {d.can.reschedule && sprint && <ItemDatesButton item={item} sprint={sprint} onDone={reload} requiresApproval={!d.can.admin} />}
            {d.can.admin && <DeleteControl target={{ kind: item.type, id: item.id, name: item.title, projectId: item.projectId, parentId: item.parentId }} />}
          </div>
        </div>
        <ItemActions item={item} can={d.can} issues={issueCounts(d.issues.map((i) => i.status))} size="lg" />
        {item.isProposed && (d.can.admin || d.can.readOnly) && <ProposalReview proposal={{ ...item, request: item.proposalRequest, ...d.proposalContext, workingDates: sprint?.workingDates, allocation: sprint }} readOnly={d.can.readOnly} onDone={reload} />}
        {item.dateChangeRequest && <p role="status" className="rounded-md border p-3 text-sm">Date change awaiting admin approval · {fmtDate(item.dateChangeRequest.plannedStartDate)} – {fmtDate(item.dateChangeRequest.plannedFinishDate)}</p>}
        {!item.isProposed && item.proposalRequest && <div className="rounded-md border p-3 text-sm"><p className="font-medium">Original developer proposal</p><p>{item.proposalRequest.title} · {item.proposalRequest.estimateHours} h · {item.proposalRequest.plannedStartDate} to {item.proposalRequest.plannedFinishDate}</p><p>{item.proposalRequest.reason}</p></div>}
      </header>

      {/* Phones: facts → content → admin/activity. Desktop: content left, all side cards right. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
        <aside className="space-y-4 lg:col-start-2 lg:row-start-1">
          <Card className="gap-4 p-4">
            <h2 className="text-sm font-semibold">Details</h2>
            {phases && <div className="space-y-1 rounded-md border bg-muted/30 p-3 text-xs"><p className="font-semibold">{sprint!.name}</p><p>Development: {item.plannedStartDate && item.plannedFinishDate ? `${fmtDate(item.plannedStartDate)} – ${fmtDate(item.plannedFinishDate)}` : "Unplanned"}</p>{phases.qaStart && phases.qaEnd && <p>QA + fixes: {fmtDate(phases.qaStart)} – {fmtDate(phases.qaEnd)}</p>}{phases.deployDate && <p>Deployment: {fmtDate(phases.deployDate)}{phases.deployDate !== phases.endDate ? ` through ${fmtDate(phases.endDate)}` : ""}</p>}</div>}
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">Assignee</dt><dd className="truncate font-medium">{assignee}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Estimate</dt><dd className="font-medium">{hoursLabel(estimateHours)}{item.hasSubtasks && <span className="text-xs font-normal text-muted-foreground"> (subtasks)</span>}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Actual</dt><dd className="font-medium">{formatDuration(actual)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Rework</dt><dd className="font-medium">{formatDuration(d.report.reworkMin)}</dd></div>
              {!item.hasSubtasks && (
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">Branch</dt>
                  <dd className="flex items-center gap-1">
                    {item.branch ? (
                      <span className="flex min-w-0 items-center gap-1.5 font-mono text-xs font-medium [overflow-wrap:anywhere]"><GitBranch className="size-3.5 shrink-0 text-muted-foreground" />{item.branch}</span>
                    ) : item.status === "todo" ? (
                      <span className="text-xs text-muted-foreground">Asked for when work starts</span>
                    ) : (
                      <span className="text-xs font-medium text-destructive">Missing — required</span>
                    )}
                    {(d.can.work || d.can.admin) && (item.branch || item.status !== "todo") && <BranchEditor itemId={item.id} branch={item.branch ?? ""} onDone={reload} />}
                  </dd>
                </div>
              )}
            </dl>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{pct}% of estimate</span>
                <span className={cn(over && "font-medium text-destructive")}>{d.report.estimateMin && d.report.actualMin > 0 ? `${d.report.variancePct > 0 ? "+" : ""}${d.report.variancePct}% vs estimate` : ""}</span>
              </div>
              <Progress value={pct} className={cn("h-2", over && "[&>div]:bg-destructive")} />
            </div>
          </Card>

          {(d.plan || d.blockedBy.length > 0 || item.hasHiddenBlockers || d.can.admin) && (
            <Card className="gap-3 p-4 text-sm">
              <h2 className="text-sm font-semibold">Schedule</h2>
              {d.plan && !isFinished(item.status) && (
                <div className="space-y-1">
                  <p className="flex items-center gap-2"><CalendarClock className="size-4 text-muted-foreground" />Projected <b>{d.plan.start ? fmtDate(d.plan.start, { day: "numeric", month: "short" }) : "—"}</b> → <b>{d.plan.finish ? fmtDate(d.plan.finish, { day: "numeric", month: "short" }) : "—"}</b></p>
                  <p className="pl-6 text-muted-foreground">{hoursLabel(d.plan.remainingHours)} left{d.plan.overEstimate && <Badge variant="outline" className="ml-2 text-destructive">Over estimate</Badge>}</p>
                </div>
              )}
              {(d.blockedBy.length > 0 || item.hasHiddenBlockers || d.can.admin) && (
                <div className="space-y-1.5">
                  <p className="flex items-center gap-2 text-muted-foreground"><Link2 className="size-4" />Can&rsquo;t start until{d.can.admin && <span className="ml-auto"><BlockedByEditor d={d} onDone={reload} /></span>}</p>
                  <div className="flex flex-wrap gap-1.5 pl-6">
                    {d.blockedBy.map((b) => (
                      <button key={b.id} onClick={() => w.openItem(b.id)} className="rounded-md bg-muted px-2 py-0.5 text-xs hover:underline">
                        {b.title} {isFinished(b.status) ? "✓" : ""}
                      </button>
                    ))}
                    {item.hasHiddenBlockers && <span className="text-xs text-muted-foreground">Waiting on work outside your assignments.</span>}
                    {!d.blockedBy.length && !item.hasHiddenBlockers && <span className="text-xs text-muted-foreground">Nothing — can start any time</span>}
                  </div>
                </div>
              )}
            </Card>
          )}

        </aside>

        <aside className="space-y-4 self-start lg:col-start-2 lg:row-start-2">
          {d.can.admin && <OverrideStatus itemId={item.id} current={item.status} onDone={reload} />}

          <Card className="gap-0 p-0">
            <details className="group">
              <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-semibold">Activity <span className="text-xs font-normal text-muted-foreground">{d.activity.length}</span></summary>
              <ul className="max-h-96 space-y-2 overflow-y-auto px-4 pb-4 text-sm">
                {d.activity.map((a) => (
                  <li key={a.id} className="space-y-0.5 border-t pt-2 first:border-0 first:pt-0">
                    <p><span className="font-medium">{name(a.actorId)}</span> <span className="text-muted-foreground">{a.text}</span></p>
                    <p className="text-xs text-muted-foreground">{timeAgo(a.createdAt)}</p>
                  </li>
                ))}
                {!d.activity.length && <li className="text-muted-foreground">No activity yet.</li>}
              </ul>
            </details>
          </Card>
        </aside>

        {/* Main column */}
        <div className="row-start-2 min-w-0 space-y-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Description</h2>
            {item.description ? (
              <p className="whitespace-pre-wrap rounded-lg border bg-card p-4 text-sm leading-relaxed">{item.description}</p>
            ) : (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No description.</p>
            )}
          </section>

          <ItemTabs key={`${tab ?? ""}|${autoAddIssue}`} initial={defaultTab}>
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
                  <button key={s.id} onClick={() => w.openItem(s.id)} className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left hover:bg-muted/50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{s.title}</span>
                      <span className="text-xs text-muted-foreground">{name(s.assigneeId)} · {hoursLabel(s.estimateHours)}{s.isProposed && " · proposed"}</span>
                    </span>
                    <StatusBadge status={s.status} />
                  </button>
                ))}
                {!d.subtasks.length && <p className="py-4 text-center text-sm text-muted-foreground">No subtasks.</p>}
                {d.can.admin && !item.isProposed && <Button variant="outline" className="w-full" onClick={() => setAddSub(true)}><Plus />Add subtask</Button>}
                {d.can.propose && <ProposeSubtask parentId={item.id} workingDates={sprint?.workingDates ?? []} allocation={sprint} onDone={reload} />}
              </TabsContent>
            )}

            {!item.hasSubtasks && (
              <TabsContent value="issues" className="pt-3"><DrawerIssues d={d} me={me} onDone={reload} autoAdd={autoAddIssue} /></TabsContent>
            )}
            <TabsContent value="history" className="pt-3"><SubmissionHistory d={d} name={name} onDone={reload} /></TabsContent>

            <TabsContent value="deps" className="space-y-3 pt-3">
              <DependencyList deps={d.dependencies} me={me} isAdmin={d.can.admin} readOnly={d.can.readOnly} showItem={false} empty="No dependencies on this item." />
            </TabsContent>

            <TabsContent value="time" className="pt-3"><TimeTab d={d} name={name} me={me} onDone={reload} /></TabsContent>

            <TabsContent value="comments" className="pt-3"><Comments d={d} name={name} me={me} onDone={reload} /></TabsContent>
          </ItemTabs>
        </div>
      </div>

      {edit && <ItemFormDialog open onOpenChange={(o) => { setEdit(o); if (!o) reload(); }} projectId={item.projectId} members={d.members} initial={item} lockEstimate={item.hasSubtasks || (d.projectStatus === "active" && !item.isProposed && item.type === "task" && (item.estimateHours > 0 || !!item.plannedStartDate || !!item.plannedFinishDate))} requesters={d.requesters} adminName={d.adminName} projectStatus={d.projectStatus} isSubtask={item.type === "subtask"} sprints={d.sprints} parentHasSubtasks={item.hasSubtasks} />}
      {addSub && <ItemFormDialog open onOpenChange={(o) => { setAddSub(o); if (!o) reload(); }} projectId={item.projectId} parentId={item.id} parentTitle={item.title} members={d.members} initial={{ assigneeId: item.assigneeId, qaRequired: item.qaRequired, priority: item.priority, sprintId: item.sprintId, plannedStartDate: item.plannedStartDate, plannedFinishDate: item.plannedFinishDate }} requesters={d.requesters} adminName={d.adminName} projectStatus={d.projectStatus} isSubtask sprints={d.sprints} />}
    </div>
  );
}

const QA_RESULT: Record<string, { label: string; fill: number; tone: Tone; motion?: Motion; glyph?: GlyphKind }> = {
  pass: { label: "QA passed", fill: 1, tone: "success", motion: "draw", glyph: "done" },
  fail: { label: "QA failed", fill: 0.85, tone: "danger", motion: "glitch", glyph: "failed" },
  pending: { label: "Waiting for QA", fill: 0.75, tone: "flow", motion: "scan", glyph: "inspect" },
  not_required: { label: "QA not required", fill: 0, tone: "muted", glyph: "struck" },
};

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
                <Liquid fill={qa.fill} tone={qa.tone} motion={qa.motion} glyph={qa.glyph} className="ml-auto">{qa.label}</Liquid>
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

/** The assignee or admin can correct the branch later (audited). */
function BranchEditor({ itemId, branch, onDone }: { itemId: string; branch: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      {branch ? (
        <Button variant="ghost" size="icon-xs" aria-label="Change branch" onClick={() => setOpen(true)}><Pencil /></Button>
      ) : (
        <Button variant="outline" size="xs" className="ml-auto" onClick={() => setOpen(true)}><Plus />Add branch</Button>
      )}
      {open && (
        <BranchDialog
          title={branch ? "Change branch" : "Add branch"}
          cta="Save branch"
          initial={branch}
          pending={pending}
          onClose={() => setOpen(false)}
          onSubmit={(b) =>
            start(async () => {
              const r = await setBranchAction(itemId, b);
              if (!r.ok) return void toast.error(r.error);
              toast.success("Branch updated");
              setOpen(false);
              onDone();
            })
          }
        />
      )}
    </>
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
      <ResponsiveDialog panel open={open} onOpenChange={setOpen} title="Can’t start until…" description="Used for planning order. The timeline won’t start this item before these finish.">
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
            {!d.can.readOnly && s.endedAt && !d.can.admin && s.userId === me && (
              <Button variant="ghost" size="xs" onClick={() => setDlg({ kind: "correct", logId: s.id, startedAt: s.startedAt, endedAt: s.endedAt! })}>Correct</Button>
            )}
          </li>
        ))}
        {!d.segments.length && <li className="px-3 py-6 text-center text-muted-foreground">No time logged yet.</li>}
      </ul>
      {d.can.work && (
        <Button variant="outline" className="w-full" disabled={!!d.item.executionBlockedReason} title={d.item.executionBlockedReason ?? undefined} onClick={() => setManual(true)}>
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
            {!d.can.readOnly && c.authorId === me && editing?.id !== c.id && <Button variant="ghost" size="icon-xs" aria-label="Edit comment" onClick={() => setEditing({ id: c.id, body: c.body })}><Pencil /></Button>}
            {!d.can.readOnly && (c.authorId === me || d.can.admin) && editing?.id !== c.id && <Button variant="ghost" size="icon-xs" aria-label="Delete comment" disabled={pending} onClick={() => remove(c.id)}><Trash2 /></Button>}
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
      {!d.can.readOnly && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send(); }}>
        <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a comment… use @username to mention someone" />
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground">{d.members.slice(0, 4).map((m) => `@${m.username}`).join(" ")}</p>
          <Button size="sm" disabled={!body.trim()} loading={pending}>Comment</Button>
        </div>
      </form>}
    </div>
  );
}

function ProposeSubtask({ parentId, workingDates, allocation, onDone }: { parentId: string; workingDates: string[]; allocation?: Partial<SprintAllocation>; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="outline" className="w-full" onClick={() => setOpen(true)}><Plus />Propose a subtask</Button>
    <ResponsiveDialog panel open={open} onOpenChange={setOpen} title="Propose a subtask" description="Suggest the effort and development dates. The admin can edit them before approving.">
      {open && <ProposalForm parentId={parentId} workingDates={workingDates} allocation={allocation} onDone={() => { setOpen(false); onDone(); }} />}
    </ResponsiveDialog>
  </>;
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
function ItemTabs({ initial, children }: { initial: string; children: React.ReactNode }) {
  const [value, setValue] = useState(initial);
  return <Tabs value={value} onValueChange={setValue}>{children}</Tabs>;
}
