import { isCalendarDate } from "./sprints";

export type ExecutionProject = { status: string; startDate: string; archived?: boolean };
export type ExecutionSprint = { startDate: string };

export function executionBlock(project: ExecutionProject | null, sprint: ExecutionSprint | null, today: string, isProposed = false): string | null {
  if (isProposed) return "This subtask is waiting for the admin's approval.";
  if (!project) return "Project not found.";
  if (project.status !== "active" || project.archived) return "Project is not Active. Ask the admin to activate it before starting work.";
  if (!isCalendarDate(project.startDate)) return "The project needs a valid start date.";
  if (today < project.startDate) return `Project starts on ${project.startDate}.`;
  if (!sprint || !isCalendarDate(sprint.startDate)) return "Assign this task to a valid sprint before starting work.";
  if (today < sprint.startDate) return `Sprint starts on ${sprint.startDate}.`;
  return null;
}
