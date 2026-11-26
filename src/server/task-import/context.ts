import "server-only";
import { createHash } from "node:crypto";
import { Project, Sprint, User, WorkItem, Leave } from "@/server/models";
import { itemSchema } from "@/lib/validation";
import { canDevelop } from "@/lib/domain/permissions";
import { getSettings } from "@/server/work";
import { validateItemSchedule } from "@/server/sprints";
import { UserError } from "@/server/auth";
import { ImportValidationError, type ImportIssue, type ImportRow, type ResolvedImportRow, type TemplateReferences } from "@/lib/task-import";
import { ImportError } from "./service";
import { sprintAllocation } from "@/lib/domain/sprints";

export type ImportSnapshot = {
  project: { id: string; name: string; status: string; archived?: boolean; memberIds: string[] };
  sprints: { id: string; name: string }[];
  users: { id: string; name: string; username: string; roles: string[]; isActive: boolean }[];
  existing: { title: string; sprintId: string }[];
};
const key = (sprintId: string, title: string) => JSON.stringify([sprintId, title.trim().toLowerCase()]);
export function resolveImportRows(rows: ImportRow[], snapshot: ImportSnapshot): ResolvedImportRow[] {
  const { project, sprints, users, existing } = snapshot;
  if (project.archived || !["planning", "active", "on_hold"].includes(project.status)) throw new ImportError("Import tasks into a live project (Planning, Active or On hold).");
  const seen = new Set<string>(); const duplicates = new Set(existing.map(row => key(row.sprintId, row.title)));
  const issues: ImportIssue[] = []; const result: ResolvedImportRow[] = [];
  for (const row of rows) {
    const sprint = sprints.filter(s => s.name === row.sprint);
    const assignee = users.filter(u => u.username.toLowerCase() === row.assigneeUsername.toLowerCase());
    if (sprint.length !== 1) issues.push({ row: row.row, field: "Sprint", message: "Choose one exact sprint name from this project's References sheet." });
    if (row.assigneeUsername && (assignee.length !== 1 || !assignee[0].isActive || !canDevelop(assignee[0]) || !project.memberIds.includes(assignee[0].id))) issues.push({ row: row.row, field: "Assignee Username", message: "Leave blank or choose an active developer username from this project's References sheet." });
    if (sprint.length !== 1 || (row.assigneeUsername && assignee.length !== 1)) continue;
    const rowKey = key(sprint[0].id, row.title);
    if (duplicates.has(rowKey)) issues.push({ row: row.row, field: "Title", message: "A task with this title already exists in this sprint. Rename it or remove this row." });
    if (seen.has(rowKey)) issues.push({ row: row.row, field: "Title", message: "Duplicate task title in this sprint." });
    seen.add(rowKey);
    const { row: rowNumber, sprint: sprintName, assigneeUsername, ...fields } = row;
    const parsed = itemSchema.safeParse({ ...fields, assigneeId: row.assigneeUsername ? assignee[0].id : null, sprintId: sprint[0].id });
    if (!parsed.success) issues.push(...parsed.error.issues.map(issue => ({ row: rowNumber, field: String(issue.path[0]), message: issue.message })));
    else result.push({ row: rowNumber, sprint: sprintName, assigneeUsername, input: parsed.data });
  }
  if (issues.length) throw new ImportValidationError(issues.slice(0, 100));
  return result;
}

async function projectReferences(projectId: string) {
  const project = await Project.findById(projectId, { name: 1, status: 1, archived: 1, memberIds: 1, startDate: 1, deadline: 1 }).lean();
  if (!project) throw new ImportError("Project not found.", 404);
  const sprints = await Sprint.find({ projectId }).sort({ _id: 1 }).lean();
  const users = await User.find({ _id: { $in: project.memberIds } }, { name: 1, username: 1, roles: 1, isActive: 1, workDays: 1, capacityHoursPerDay: 1 }).sort({ _id: 1 }).lean();
  return { project, sprints, users };
}
export async function importTemplateReferences(projectId: string): Promise<TemplateReferences> {
  const { project, sprints, users } = await projectReferences(projectId);
  return { projectName: project.name, sprints: sprints.map(s => ({ name: s.name, developmentDates: s.workingDates.slice(0, sprintAllocation(s.workingDates.length, s).developmentDays) })), developers: users.filter(u => u.isActive && canDevelop(u)).map(u => ({ name: u.name, username: u.username })) };
}
export async function inspectTaskImport(projectId: string, rows: ImportRow[]) {
  const { project, sprints, users } = await projectReferences(projectId);
  const existing = await WorkItem.find({ projectId, parentId: null }, { title: 1, sprintId: 1 }).sort({ _id: 1 }).limit(10001).lean();
  if (existing.length > 10000) throw new ImportError("This project has too many tasks to review in one import.");
  const leave = await Leave.find({ $or: [{ userId: null }, { userId: { $in: project.memberIds } }] }).sort({ _id: 1 }).lean();
  const settings = await getSettings();
  const snapshot: ImportSnapshot = { project: { id: String(project._id), name: project.name, status: project.status, archived: project.archived, memberIds: project.memberIds.map(String) }, sprints: sprints.map(s => ({ id: String(s._id), name: s.name })), users: users.map(u => ({ id: String(u._id), name: u.name, username: u.username, roles: u.roles, isActive: u.isActive })), existing: existing.map(item => ({ title: item.title, sprintId: String(item.sprintId) })) };
  const resolved = resolveImportRows(rows, snapshot);
  const issues: ImportIssue[] = [];
  for (const row of resolved) {
    try { await validateItemSchedule(projectId, row.input); }
    catch (error) { if (!(error instanceof UserError)) throw error; issues.push({ row: row.row, field: "Development schedule", message: error.message }); }
  }
  if (issues.length) throw new ImportValidationError(issues);
  const fingerprint = createHash("sha256").update(JSON.stringify({ project, sprints, users, existing, leave, settings })).digest("hex");
  return { projectName: project.name, fingerprint, rows: resolved };
}
