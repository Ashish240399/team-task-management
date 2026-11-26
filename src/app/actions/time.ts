"use server";
import { revalidatePath } from "next/cache";
import { fromZonedTime } from "date-fns-tz";
import { connectDb } from "@/server/db";
import { assertCanView, assertCanViewItem, getSettings, loadItem } from "@/server/work";
import { actor, adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { activity, audit, notify } from "@/server/audit";
import { TimeCorrection, TimeLog, User } from "@/server/models";
import { canWorkOnItem } from "@/lib/domain/permissions";
import { validateTimeRange } from "@/lib/domain/manual-time";
import { splitAtMidnight, formatDuration } from "@/lib/domain/time";
import { correctionSchema, manualEntrySchema } from "@/lib/validation";
import type { z } from "zod";
import { assertExecution } from "@/server/execution";
import { withItemPlanning, withTimeLogPlanning, withTimeCorrectionPlanning } from "@/server/planning-transaction";

const refresh = () => revalidatePath("/", "layout");

async function range(date: string, start: string, end: string) {
  const { timezone } = await getSettings();
  return { start: fromZonedTime(`${date}T${start}:00`, timezone), end: fromZonedTime(`${date}T${end}:00`, timezone), tz: timezone };
}

async function userLogs(userId: string, workItemId: string) {
  const logs = await TimeLog.find({ userId, workItemId, approvalStatus: { $ne: "rejected" } }, { startedAt: 1, endedAt: 1 }).lean();
  return logs.map((l) => ({ id: l._id.toString(), startedAt: l.startedAt, endedAt: l.endedAt }));
}

async function adminIds() {
  return (await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean()).map((a) => a._id.toString());
}

/** TMR-9: a forgotten timer. Pending until the admin approves (admin's own entries count straight away). */
export async function addManualEntryAction(input: z.input<typeof manualEntrySchema>) {
  return run(() => withItemPlanning(manualEntrySchema.parse(input).itemId, async () => {
    await connectDb();
    const user = await actor();
    const v = manualEntrySchema.parse(input);
    const item = await loadItem(v.itemId);
    await assertCanView(user, item.projectId);
    if (!canWorkOnItem(user, { assigneeId: item.assigneeId?.toString() })) throw new UserError("You can only add time to your own items.");
    const { start, end, tz } = await range(v.date, v.start, v.end);
    await assertExecution(item, start);
    const errors = validateTimeRange({ start, end, now: new Date(), existing: await userLogs(user.id, v.itemId) });
    if (errors.length) throw new UserError(errors.join(" · "));
    const [piece] = splitAtMidnight(start, end, tz);
    await TimeLog.create({
      workItemId: item._id,
      projectId: item.projectId,
      userId: user.id,
      kind: item.qaCycles > 0 ? "rework" : "dev",
      source: "manual",
      approvalStatus: user.isAdmin ? "approved" : "pending",
      startedAt: start,
      endedAt: end,
      durationMin: piece.durationMin,
      workDate: piece.workDate,
      reason: v.reason,
      submissionNumber: item.submissionCount + 1,
    });
    await activity(item.id, user.id, `added ${formatDuration(piece.durationMin)} manually (${v.reason})${user.isAdmin ? "" : " — waiting for approval"}`);
    if (!user.isAdmin) await notify(await adminIds(), { type: "manual_entry", text: `${user.name} added ${formatDuration(piece.durationMin)} manually on “${item.title}” — approve it?`, href: "/approvals" });
    refresh();
  }));
}

/** TMR-8: members can't edit time — they ask for a correction. */
export async function requestCorrectionAction(logId: string, input: z.input<typeof correctionSchema>) {
  return run(() => withTimeLogPlanning(logId, async () => {
    await connectDb();
    const user = await actor();
    const v = correctionSchema.parse(input);
    const log = await TimeLog.findById(logId);
    if (!log || !log.userId.equals(user.id)) throw new UserError("You can only correct your own time.");
    const item = await loadItem(String(log.workItemId));
    await assertCanViewItem(user, item);
    if (!log.endedAt) throw new UserError("Stop the timer before asking for a correction.");
    if (await TimeCorrection.exists({ timeLogId: log._id, status: "pending" })) throw new UserError("There's already a correction waiting for this entry.");
    const { start, end } = await range(v.date, v.start, v.end);
    await assertExecution(item, start);
    const errors = validateTimeRange({ start, end, now: new Date(), existing: await userLogs(user.id, String(log.workItemId)), ignoreId: log.id });
    if (errors.length) throw new UserError(errors.join(" · "));
    await TimeCorrection.create({ timeLogId: log._id, workItemId: log.workItemId, requesterId: user.id, originalStart: log.startedAt, originalEnd: log.endedAt, requestedStart: start, requestedEnd: end, reason: v.reason });
    await notify(await adminIds(), { type: "correction", text: `${user.name} asked to correct a time entry: ${v.reason}`, href: "/approvals" });
    refresh();
  }));
}

async function rewriteLog(logId: string, start: Date, end: Date) {
  const log = await TimeLog.findById(logId);
  if (!log) throw new UserError("That time entry no longer exists.");
  await assertExecution(await loadItem(String(log.workItemId)), start);
  const { timezone } = await getSettings();
  const [first, ...rest] = splitAtMidnight(start, end, timezone);
  const before = { startedAt: log.startedAt, endedAt: log.endedAt, durationMin: log.durationMin };
  Object.assign(log, { startedAt: first.startedAt, endedAt: first.endedAt, durationMin: first.durationMin, workDate: first.workDate, needsReview: false });
  await log.save();
  const base = log.toObject();
  for (const p of rest) await TimeLog.create({ ...base, _id: undefined, createdAt: undefined, updatedAt: undefined, ...p });
  return { log, before };
}

export async function decideManualEntryAction(logId: string, approve: boolean, note?: string) {
  return run(() => withTimeLogPlanning(logId, async () => {
    await connectDb();
    const admin = await adminActor();
    if (!approve && !note?.trim()) throw new UserError("Say why you're rejecting it — the person will see this.");
    const log = await TimeLog.findById(logId);
    if (!log || log.approvalStatus !== "pending") throw new UserError("This entry was already handled.");
    if (approve) await assertExecution(await loadItem(String(log.workItemId)), log.startedAt);
    log.approvalStatus = approve ? "approved" : "rejected";
    await log.save();
    await audit(admin.id, "timeLog", log.id, approve ? "approve_manual" : "reject_manual", null, note?.trim() ? { reason: note.trim() } : null);
    await notify([log.userId.toString()], { type: "manual_decided", text: `Your manual entry of ${formatDuration(log.durationMin)} was ${approve ? "approved" : "rejected"}${!approve && note?.trim() ? `: ${note.trim()}` : "."}` });
    refresh();
  }));
}

export async function decideCorrectionAction(id: string, approve: boolean, note?: string) {
  return run(() => withTimeCorrectionPlanning(id, async () => {
    await connectDb();
    const admin = await adminActor();
    const c = await TimeCorrection.findById(id);
    if (!c || c.status !== "pending") throw new UserError("This correction was already handled.");
    if (!approve && !note?.trim()) throw new UserError("Say why you're rejecting it — the person will see this.");
    if (approve) {
      const { before } = await rewriteLog(c.timeLogId.toString(), c.requestedStart, c.requestedEnd);
      await audit(admin.id, "timeLog", c.timeLogId.toString(), "correction_approved", before, { startedAt: c.requestedStart, endedAt: c.requestedEnd });
    }
    Object.assign(c, { status: approve ? "approved" : "rejected", decidedBy: admin.id, decidedAt: new Date(), decisionNote: note ?? null });
    await c.save();
    await notify([c.requesterId.toString()], { type: "correction_decided", text: `Your time correction was ${approve ? "approved" : "rejected"}${note ? `: ${note}` : ""}.` });
    refresh();
  }));
}

/** Admin: edit a time entry directly (audited) — e.g. after an auto-pause. */
export async function adminEditLogAction(logId: string, input: z.input<typeof correctionSchema>) {
  return run(() => withTimeLogPlanning(logId, async () => {
    await connectDb();
    const admin = await adminActor();
    const v = correctionSchema.parse(input);
    const log = await TimeLog.findById(logId, { userId: 1, workItemId: 1 }).lean();
    if (!log) throw new UserError("That time entry no longer exists.");
    const { start, end } = await range(v.date, v.start, v.end);
    const errors = validateTimeRange({ start, end, now: new Date(), existing: await userLogs(log.userId.toString(), String(log.workItemId)), ignoreId: logId });
    if (errors.length) throw new UserError(errors.join(" · "));
    const { before } = await rewriteLog(logId, start, end);
    await audit(admin.id, "timeLog", logId, "edit", before, { startedAt: start, endedAt: end, reason: v.reason });
    refresh();
  }));
}

export async function markReviewedAction(logId: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    await TimeLog.updateOne({ _id: logId }, { needsReview: false });
    await audit(admin.id, "timeLog", logId, "reviewed");
    refresh();
  });
}
