"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { approveProposalAction, proposeSubtaskAction, proposeTaskAction } from "@/app/actions/items";
import { proposalCapacity, proposalImpact, type ProposalReviewData } from "@/lib/domain/proposals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DevelopmentDateFields, developmentDatesError } from "@/components/projects/sprint-fields";
import { SprintFields, initialSchedule } from "@/components/projects/sprint-fields";
import type { SprintAllocation, SprintRow } from "@/lib/domain/sprints";

type ProposalTarget = { parentId: string; workingDates: string[]; projectId?: never; sprints?: never; initialSprintId?: never } | { projectId: string; sprints: SprintRow[]; initialSprintId?: string; parentId?: never; workingDates?: never };
export function ProposalForm({ parentId, projectId, workingDates: parentDates = [], allocation: parentAllocation, sprints = [], initialSprintId, onDone }: ProposalTarget & { allocation?: Partial<SprintAllocation>; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hours, setHours] = useState("");
  const [reason, setReason] = useState("");
  const [range, setRange] = useState(() => projectId ? initialSchedule(sprints, { sprintId: initialSprintId }) : initialSchedule([{ id: "", projectId: "", name: "", startDate: parentDates[0] ?? "", workingDates: parentDates, ...parentAllocation }]));
  const selectedSprint = projectId ? sprints.find((sprint) => sprint.id === range.sprintId) : undefined;
  const workingDates = projectId ? selectedSprint?.workingDates ?? [] : parentDates;
  const allocation = projectId ? selectedSprint : parentAllocation;
  const [pending, start] = useTransition();
  const validHours = Number(hours) > 0 && Number(hours) <= 500 && Number.isInteger(Number(hours) * 4);
  const disabled = !title.trim() || !validHours || !!developmentDatesError(workingDates, range, allocation);
  return <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (disabled || pending) return; start(async () => {
    const input = { title, description, estimateHours: Number(hours), reason, plannedStartDate: range.plannedStartDate, plannedFinishDate: range.plannedFinishDate };
    const result = projectId ? await proposeTaskAction(projectId, { ...input, sprintId: range.sprintId }) : await proposeSubtaskAction(parentId!, input);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Proposed — waiting for approval"); onDone();
  }); }}>
    <Label>{projectId ? "Task title" : "Subtask title"}<Input aria-label={projectId ? "Task title" : "Subtask title"} required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></Label>
    <Label>Description<Textarea aria-label={projectId ? "Task description" : "Subtask description"} value={description} onChange={(event) => setDescription(event.target.value)} /></Label>
    <Label>Estimated hours<Input aria-label="Estimated hours" type="number" min={0.25} max={500} step={0.25} value={hours} onChange={(event) => setHours(event.target.value)} /></Label>
    {projectId ? <SprintFields sprints={sprints} value={range} onChange={setRange} /> : <DevelopmentDateFields workingDates={workingDates} allocation={allocation} value={range} onChange={(dates) => setRange((current) => ({ ...current, ...dates }))} />}
    <Label>Reason for proposal (optional)<Textarea aria-label="Reason for proposal" maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></Label>
    <p className="text-xs text-muted-foreground">Your estimate and dates are requests. The admin can edit them before approval. Pending work does not change the plan.</p>
    <Button className="w-full" disabled={disabled} loading={pending}>{projectId ? "Send for approval" : "Send proposal"}</Button>
  </form>;
}

export function ProposalReview({ proposal: p, onDone, readOnly = false }: { proposal: ProposalReviewData; onDone: () => void; readOnly?: boolean }) {
  const [title, setTitle] = useState(p.title);
  const [description, setDescription] = useState(p.description);
  const [hours, setHours] = useState(p.estimateHours ? String(p.estimateHours) : "");
  const [range, setRange] = useState(() => {
    const initial = initialSchedule([{ id: "", projectId: "", name: "", startDate: p.workingDates?.[0] ?? "", workingDates: p.workingDates ?? [], ...p.allocation }], p);
    return { plannedStartDate: initial.plannedStartDate, plannedFinishDate: initial.plannedFinishDate };
  });
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const impact = p.parentPlan ? proposalImpact(p.parentPlan, p.approvedChildren ?? [], { estimateHours: Number(hours), ...range }) : null;
  const capacity = p.capacity && p.parentPlan && impact ? proposalCapacity(p.capacity, { estimateHours: Number(hours), ...range }, p.parentPlan, impact.remainderHours) : null;
  const validHours = Number(hours) > 0 && Number(hours) <= 500 && Number.isInteger(Number(hours) * 4);
  const dateError = developmentDatesError(p.workingDates ?? [], range, p.allocation);
  const scopeBlocked = !!impact?.requiresScopeApproval && (!confirmed || !reason.trim());
  const disabled = !title.trim() || !validHours || !!dateError || scopeBlocked || !!capacity?.individualExceeded;
  const changed = title !== p.title || description !== p.description || Number(hours) !== p.estimateHours || range.plannedStartDate !== p.plannedStartDate || range.plannedFinishDate !== p.plannedFinishDate;
  const decide = (approve: boolean) => start(async () => {
    const result = await approveProposalAction(p.id, Number(hours), approve, reason, range, { title, description, scopeConfirmed: confirmed, scopeReason: reason, impactKey: impact?.key });
    if (!result.ok) return void toast.error(result.error);
    toast.success(approve ? "Approved" : "Rejected"); onDone();
  });
  return <div className="w-full space-y-3 rounded-lg border p-3 text-sm">
    {p.request && <div className="rounded-md bg-muted/40 p-2"><p>Requested: {p.request.estimateHours} h · {p.request.plannedStartDate} to {p.request.plannedFinishDate}</p><p>{p.request.reason}</p></div>}
    {readOnly ? <div className="space-y-1">
      <p className="font-medium">{p.title} · {p.estimateHours ?? 0} h</p>
      <p className="whitespace-pre-wrap">{p.description}</p>
      <p>Development dates: {p.plannedStartDate ?? "Unplanned"} to {p.plannedFinishDate ?? "Unplanned"}</p>
    </div> : <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Label>Title<Input aria-label={`Title for ${p.title}`} value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} /></Label>
        <Label>Estimate (h)<Input type="number" step={0.25} min={0.25} max={500} placeholder="hours" aria-label={`Estimate for ${p.title}`} value={hours} onChange={(event) => { setHours(event.target.value); setConfirmed(false); }} /></Label>
      </div>
      <Label>Description<Textarea aria-label={`Description for ${p.title}`} value={description} onChange={(event) => setDescription(event.target.value)} /></Label>
      <DevelopmentDateFields workingDates={p.workingDates} allocation={p.allocation} value={range} labelSuffix={` for ${p.title}`} onChange={(value) => { setRange(value); setConfirmed(false); }} />
    </>}
    {impact && validHours && <div className="space-y-1 rounded-md bg-muted/40 p-2" aria-label="Approval impact">
      <p>Current task: {impact.currentHours} h → {impact.resultingHours} h after approval ({impact.resultingHours - impact.currentHours >= 0 ? "+" : ""}{impact.resultingHours - impact.currentHours} h)</p>
      <p>Original task: {(p.originalPlan ?? p.parentPlan)?.estimateHours} h · {(p.originalPlan ?? p.parentPlan)?.plannedStartDate ?? "Unplanned"} to {(p.originalPlan ?? p.parentPlan)?.plannedFinishDate ?? "Unplanned"}</p>
      <p>Resulting development dates: {impact.plannedStartDate ?? "Unplanned"} to {impact.plannedFinishDate ?? "Unplanned"}</p>
      {impact.remainderHours > 0 && <p>Includes {impact.remainderHours} h of Remaining work.</p>}
    </div>}
    {!!p.approvedChildren?.length && <div><p className="font-medium">Approved subtasks</p><ul className="list-inside list-disc text-xs text-muted-foreground">{p.approvedChildren.map((child, index) => <li key={index}>{child.title ?? "Approved subtask"} · {child.assigneeName ?? ""} · {child.estimateHours} h · {child.plannedStartDate ?? "Unplanned"} to {child.plannedFinishDate ?? "Unplanned"}</li>)}</ul></div>}
    {validHours && !dateError && capacity?.warnings.map((warning) => <p key={warning} role="alert" className="text-xs text-warning-foreground">{warning}</p>)}
    {!readOnly && <>
      {impact?.requiresScopeApproval && <Label className="flex items-center gap-2"><Checkbox checked={confirmed} onCheckedChange={(value) => setConfirmed(value === true)} />I explicitly approve this scope increase or date extension</Label>}
      <Label>Decision reason<Textarea aria-label={`Decision reason for ${p.title}`} placeholder="Required for a scope increase or rejection" value={reason} onChange={(event) => setReason(event.target.value)} /></Label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={pending} disabled={disabled} title={!hours ? "Set an estimate first" : dateError ?? (scopeBlocked ? "Confirm the scope change and provide a reason" : undefined)} onClick={() => decide(true)}>{changed && p.request && !impact?.requiresScopeApproval ? "Edit and approve" : "Approve"}</Button>
        <Button size="sm" variant="outline" disabled={pending || !reason.trim()} onClick={() => decide(false)}>Reject</Button>
      </div>
      <p className="text-xs text-muted-foreground">Final dates and assignee capacity are checked again when you approve.</p>
    </>}
  </div>;
}
