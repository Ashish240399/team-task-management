import "server-only";
import { Activity, AuditLog, Notification } from "./models";
import { sendPush } from "./push";
import { deferPlanningEffect } from "./planning-transaction";
import { currentAssistantCommandId } from "./assistant/audit-context";

export async function audit(actorId: string, entity: string, entityId: string | null, action: string, before?: unknown, after?: unknown) {
  const assistantCommandId = currentAssistantCommandId();
  await AuditLog.create({ actorId, entity, entityId, action, before: before ?? null, after: after ?? null, ...(assistantCommandId ? { assistantCommandId } : {}) });
}

export async function activity(workItemId: string, actorId: string, text: string) {
  await Activity.create({ workItemId, actorId, text });
}

export async function notify(userIds: (string | null | undefined)[], n: { type: string; text: string; href?: string; refId?: string }, exceptId?: string) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x && x !== exceptId))];
  if (!ids.length) return;
  await Notification.insertMany(ids.map((userId) => ({ userId, ...n })));
  const push = () => sendPush(ids, { title: "TeamTrack", body: n.text, url: n.href ?? "/notifications" });
  if (!deferPlanningEffect(push)) await push();
}
