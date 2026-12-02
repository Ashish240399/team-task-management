import { minutesBetween } from "./time";
import { timerSnapshot } from "./timer";
import { deriveParentStatus, isFinished, STATUS_LABEL, type Status } from "./workflow";
import { rollupSchedule, type SprintRow } from "./sprints";

export type SprintExportItem = {
  id: string; parentId: string | null; title: string; description: string; status: string; priority: string;
  assigneeId: string | null; estimateHours: number; isProposed: boolean;
  plannedStartDate?: string | null; plannedFinishDate?: string | null; completedAt?: Date | null; branch?: string | null;
};
export type SprintExportLog = {
  id: string; itemId: string; userId: string; kind: string; source: string; approvalStatus: string;
  workDate: string; startedAt: Date; endedAt: Date | null; durationMin: number;
  reason?: string | null; pauseReason?: string | null; submissionNumber?: number | null; autoPaused?: boolean; needsReview?: boolean;
  confirmedAt?: Date | null; confirmationRequestedAt?: Date | null;
};
export type SprintExportSubmission = {
  id: string; itemId: string; number: number; developerId: string; submittedAt: Date; devHoursSinceLast: number; qaRequired: boolean;
  qa: { userId?: string | null; result: string; at?: Date | null; reason?: string | null; qaHours?: number };
  note?: string | null; fixDescription?: string | null; commits?: { url?: string | null; description?: string | null }[];
};
export type SprintExportEvent = { itemId: string; actorId: string; action: string; at: Date; fromStatus?: string; toStatus?: string };
export type SprintHoursInput = {
  project: { id: string; code: string; name: string; status: string; startDate?: Date | null; deadline?: Date | null }; sprint: SprintRow;
  timezone: string; autoPauseHours: number; exportedAt: Date; items: SprintExportItem[]; logs: SprintExportLog[];
  submissions: SprintExportSubmission[]; events: SprintExportEvent[]; people: { id: string; name: string; username: string }[];
};

const nonnegative = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
const earliest = (dates: Date[]) => dates.length ? new Date(Math.min(...dates.map(date => date.getTime()))) : null;
const latest = (dates: Date[]) => dates.length ? new Date(Math.max(...dates.map(date => date.getTime()))) : null;

/** Read-only snapshot: never invokes timer maintenance or mutates input documents. */
export function buildSprintHoursReport(input: SprintHoursInput) {
  const itemById = new Map(input.items.map(item => [item.id, item]));
  const personById = new Map(input.people.map(person => [person.id, person]));
  const name = (id?: string | null) => {
    if (!id) return "";
    const person = personById.get(id);
    if (!person?.name) return `Unavailable (${id})`;
    return input.people.filter(other => other.name === person.name).length > 1 ? `${person.name} (${person.username ? `@${person.username}` : id})` : person.name;
  };
  const children = (id: string) => input.items.filter(item => item.parentId === id);
  const descendants = (id: string, seen = new Set<string>()): string[] => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [id, ...children(id).flatMap(child => descendants(child.id, seen))];
  };
  const logs = input.logs.filter(log => itemById.has(log.itemId)).map(log => {
    const snapshot = !log.endedAt && log.source === "timer" ? timerSnapshot(log, input.exportedAt, input.autoPauseHours, input.timezone) : null;
    const runningMin = snapshot ? nonnegative(minutesBetween(log.startedAt, snapshot.endedAt)) : 0;
    return {
      ...log, itemTitle: itemById.get(log.itemId)!.title,
      parentTitle: itemById.get(itemById.get(log.itemId)!.parentId ?? "")?.title ?? "",
      personName: name(log.userId), recordedHours: log.endedAt ? nonnegative(log.durationMin) / 60 : 0,
      runningHours: runningMin / 60, effectiveEnd: snapshot?.endedAt ?? log.endedAt,
      timerState: log.endedAt ? "Closed" : snapshot?.autoPaused ? "Cutoff reached" : snapshot ? "Running" : "Open entry",
    };
  });
  type Log = typeof logs[number];
  const totals = (rows: Log[]) => {
    const approved = rows.filter(log => log.approvalStatus === "approved" && log.endedAt);
    const byKind = (kind: string) => approved.filter(log => log.kind === kind).reduce((sum, log) => sum + nonnegative(log.durationMin), 0) / 60;
    return {
      devHours: byKind("dev"), reworkHours: byKind("rework"), qaHours: byKind("qa"),
      actualHours: approved.reduce((sum, log) => sum + nonnegative(log.durationMin), 0) / 60,
      pendingHours: rows.filter(log => log.approvalStatus === "pending").reduce((sum, log) => sum + (log.endedAt ? nonnegative(log.durationMin) : log.runningHours * 60), 0) / 60,
      rejectedHours: rows.filter(log => log.approvalStatus === "rejected").reduce((sum, log) => sum + (log.endedAt ? nonnegative(log.durationMin) : log.runningHours * 60), 0) / 60,
      runningHours: rows.filter(log => log.approvalStatus === "approved" && !log.endedAt).reduce((sum, log) => sum + log.runningHours * 60, 0) / 60,
    };
  };
  const completion = (item: SprintExportItem, effectiveStatus: string) => {
    if (!isFinished(effectiveStatus)) return { completedAt: null, completedBy: "", completionSource: "" };
    const approvedChildren = children(item.id).filter(child => !child.isProposed);
    if (approvedChildren.length) return { completedAt: latest(approvedChildren.flatMap(child => child.completedAt ? [child.completedAt] : [])), completedBy: "See subtasks", completionSource: "Derived from subtasks" };
    // Audit is written after setStatus's timestamp. Never match an older completion to a later override.
    const event = item.completedAt ? input.events.filter(event => event.itemId === item.id && event.toStatus === item.status && event.at >= item.completedAt! && event.at.getTime() - item.completedAt!.getTime() <= 60_000)
      .sort((a, b) => b.at.getTime() - a.at.getTime())[0] : undefined;
    const source = event && ({ submit: "No-QA submission", pass: "QA acceptance", status_override: "Admin override" } as Record<string, string>)[event.action];
    return { completedAt: item.completedAt ?? null, completedBy: event && source ? name(event.actorId) : "Not recorded", completionSource: source ?? "Not recorded" };
  };
  const deliveries = input.submissions.filter(submission => itemById.has(submission.itemId)).sort((a, b) => a.itemId.localeCompare(b.itemId) || a.number - b.number).map(submission => ({
    ...submission, itemTitle: itemById.get(submission.itemId)!.title, developerName: name(submission.developerId), qaName: name(submission.qa.userId),
    commitLinks: (submission.commits ?? []).map(commit => commit.url ?? "").filter(Boolean).join("\n"),
    commitDescriptions: (submission.commits ?? []).map(commit => commit.description ?? "").filter(Boolean).join("\n"),
  }));
  const items = input.items.map(item => {
    const ownLogs = logs.filter(log => log.itemId === item.id);
    const approved = ownLogs.filter(log => log.approvalStatus === "approved" && log.endedAt);
    const subtree = new Set(descendants(item.id));
    const rollup = totals(logs.filter(log => subtree.has(log.itemId)));
    const submissions = deliveries.filter(submission => submission.itemId === item.id);
    const last = submissions.at(-1);
    const approvedChildren = children(item.id).filter(child => !child.isProposed);
    const effectiveStatus = approvedChildren.length ? deriveParentStatus(approvedChildren.map(child => child.status as Status)) : item.status;
    const effectivePlan = approvedChildren.length ? { ...rollupSchedule(approvedChildren), estimateHours: approvedChildren.reduce((sum, child) => sum + nonnegative(child.estimateHours), 0) } : {};
    const deliveryPeople = deliveries.filter(submission => subtree.has(submission.itemId)).flatMap(submission => [submission.developerId, ...(["pass", "fail"].includes(submission.qa.result) && submission.qa.userId ? [submission.qa.userId] : [])]);
    const contributorIds = [...new Set([...logs.filter(log => subtree.has(log.itemId) && log.approvalStatus === "approved").map(log => log.userId), ...deliveryPeople])];
    const override = input.events.filter(event => event.itemId === item.id && event.action === "status_override").sort((a, b) => b.at.getTime() - a.at.getTime())[0];
    return {
      ...item, ...effectivePlan, status: effectiveStatus, statusLabel: STATUS_LABEL[effectiveStatus as Status] ?? effectiveStatus,
      storedStatusLabel: STATUS_LABEL[item.status as Status] ?? item.status,
      lastOverrideAt: override?.at ?? null, lastOverrideBy: override ? name(override.actorId) : "", lastOverrideStatus: override?.toStatus ? STATUS_LABEL[override.toStatus as Status] ?? override.toStatus : "",
      parentTitle: itemById.get(item.parentId ?? "")?.title ?? "", assigneeName: name(item.assigneeId) || "Unassigned",
      contributors: contributorIds.map(id => name(id)).join("; "),
      actualStart: earliest(approved.map(log => log.startedAt)), actualEnd: latest(approved.flatMap(log => log.endedAt ? [log.endedAt] : [])),
      runningStart: earliest(ownLogs.filter(log => log.approvalStatus === "approved" && !log.endedAt && log.source === "timer").map(log => log.startedAt)),
      ...totals(ownLogs), rollupActualHours: rollup.actualHours,
      ...completion(item, effectiveStatus), submittedAt: last?.submittedAt ?? null, submittedBy: last?.developerName ?? "",
      qaResult: last?.qa.result ?? "", qaBy: last?.qaName ?? "", qaAt: last?.qa.at ?? null,
    };
  });
  const people = [...new Set([...logs.map(log => log.userId), ...deliveries.flatMap(submission => [submission.developerId, ...(["pass", "fail"].includes(submission.qa.result) && submission.qa.userId ? [submission.qa.userId] : [])])])].sort().map(id => ({ id, name: name(id), username: personById.get(id)?.username ?? "", ...totals(logs.filter(log => log.userId === id)) }));
  const parents = new Set(input.items.filter(item => !item.isProposed && item.parentId).map(item => item.parentId));
  const plannedHours = input.items.filter(item => !item.isProposed && !parents.has(item.id)).reduce((sum, item) => sum + nonnegative(item.estimateHours), 0);
  const total = totals(logs);
  const statusCounts = Object.fromEntries(Object.entries(STATUS_LABEL).map(([status, label]) => [label, items.filter(item => item.status === status).length]));
  return {
    summary: { plannedHours, ...total, varianceHours: total.devHours + total.reworkHours - plannedHours, taskCount: input.items.filter(item => !item.parentId).length, subtaskCount: input.items.filter(item => item.parentId).length, proposalCount: input.items.filter(item => item.isProposed).length, statusCounts },
    items, people, logs, deliveries,
  };
}
