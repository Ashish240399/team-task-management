import "server-only";
import { Project, Settings, Sprint } from "./models";
import { UserError } from "./auth";
import { executionBlock } from "@/lib/domain/execution";
import { workDateOf } from "@/lib/domain/time";

type Subject = { projectId: unknown; sprintId?: unknown; isProposed?: boolean };

/** Re-read current state on every mutation; callers must not trust a rendered button. */
export async function executionReason(item: Subject, at = new Date()): Promise<string | null> {
  const project = await Project.findById(item.projectId).lean();
  const sprint = item.sprintId ? await Sprint.findById(item.sprintId).lean() : null;
  const settings = await Settings.findOne({ key: "global" }).lean();
  const timezone = process.env.APP_TIMEZONE || settings?.timezone || "Asia/Kolkata";
  const date = project?.startDate ? new Date(project.startDate) : null;
  return executionBlock(project ? { status: project.status, archived: project.archived, startDate: date && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "" } : null,
    sprint && String(sprint.projectId) === String(item.projectId) ? { startDate: sprint.startDate } : null, workDateOf(at, timezone), item.isProposed);
}

export async function assertExecution(item: Subject, at = new Date()) {
  const reason = await executionReason(item, at);
  if (reason) throw new UserError(reason);
}
