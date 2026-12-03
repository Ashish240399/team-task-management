import "server-only";
import { handoffSchema, type Handoff } from "@/lib/assistant/contracts";

type Target = "project" | "item" | "user" | "calendar" | "none";
type Capability = { id: string; title: string; area: string; boundary: string; target: Target; href: string; mode: "handoff" };
const group = (area: string, file: string, target: Target, href: string, operations: Record<string, string>): Capability[] =>
  Object.entries(operations).map(([id, title]) => ({ id, title, area, boundary: `${file}#${id}`, target, href, mode: "handoff" }));

/** Navigation inventory retained for historical chat cards. Executable coverage lives in operations.ts. */
export const capabilities: readonly Capability[] = [
  ...group("Team and credentials", "users.ts", "none", "/users", {
    generatePasswordAction: "Generate a password", createUserAction: "Add a teammate", updateUserAction: "Edit a teammate",
    revealPasswordAction: "Reveal credentials securely", resetPasswordAction: "Reset a password", setActiveAction: "Activate or deactivate an account",
    unlockAction: "Unlock an account", forceLogoutAction: "Sign out a teammate",
  }),
  ...group("Own account", "users.ts", "none", "/dashboard", { changeOwnCredentialsAction: "Change my login credentials" }),
  ...group("Projects", "projects.ts", "none", "/projects?new=1", { createProjectAction: "Create a project" }),
  ...group("Projects", "projects.ts", "project", "/projects", { updateProjectAction: "Edit project details or membership", deleteProjectAction: "Delete a project and all its work", changeProjectDateAction: "Change a project date with a reason" }),
  ...group("Sprints", "sprints.ts", "project", "/projects", { saveSprintAction: "Create or edit a sprint", deleteSprintAction: "Delete a sprint and its work" }),
  ...group("Tasks and comments", "items.ts", "project", "/projects", { createItemAction: "Create a task or subtask", proposeTaskAction: "Propose a task for approval" }),
  ...group("Tasks and comments", "items.ts", "item", "/items", {
    updateItemAction: "Edit a task", proposeSubtaskAction: "Propose a subtask", approveProposalAction: "Review a task proposal",
    updateItemDatesAction: "Change development dates", decideItemDatesAction: "Review a development date change",
    addCommentAction: "Add a task comment", editCommentAction: "Edit a task comment", deleteCommentAction: "Delete a task comment", deleteItemAction: "Delete a task",
  }),
  ...group("Planning", "planning.ts", "project", "/projects", { previewChangeRequestAction: "Preview a Change Request", applyChangeRequestAction: "Apply a Change Request" }),
  ...group("Planning", "planning.ts", "none", "/workload", { reorderQueueAction: "Reorder a work queue" }),
  ...group("Planning", "planning.ts", "item", "/items", { setBlockedByAction: "Set task blockers" }),
  ...group("Work, QA and dependencies", "work.ts", "item", "/items", {
    startTimerAction: "Start or resume work", setBranchAction: "Set a branch", markPartialAction: "Mark a task partially complete", completeAction: "Submit or complete work",
    startQaAction: "Start QA", finishTestingAction: "Finish QA (Done / Send back)", raiseDependencyAction: "Raise a dependency",
    dependencyAction: "Update a dependency", overrideStatusAction: "Override status with a reason",
  }),
  ...group("Work", "work.ts", "item", "/items", { pauseTimerAction: "Pause the selected task timer" }),
  ...group("Issues", "issues.ts", "item", "/items", { createIssueAction: "Create an issue", issueAction: "Transition an issue", issueCommentAction: "Comment on an issue" }),
  ...group("Task time (Time tab)", "time.ts", "item", "/items", {
    addManualEntryAction: "Add manual time", requestCorrectionAction: "Request a time correction", adminEditLogAction: "Edit a time entry",
  }),
  ...group("Approvals", "time.ts", "none", "/approvals", { decideManualEntryAction: "Review manual time", decideCorrectionAction: "Review a time correction", markReviewedAction: "Review an auto-paused entry" }),
  ...group("Calendar", "admin.ts", "calendar", "/settings", { addLeaveAction: "Add a holiday or personal leave", deleteLeaveAction: "Remove a holiday or personal leave" }),
  ...group("Settings", "admin.ts", "none", "/settings", { updateSettingsAction: "Update application settings" }),
  ...group("Work schedules", "admin.ts", "user", "/users", { setWorkDaysAction: "Set a teammate's work days" }),
  ...group("Dependencies and submissions", "admin.ts", "item", "/items", { convertDependencyAction: "Convert a dependency to a task", fixCommitLinkAction: "Fix a submission commit link" }),
  ...group("Browser push", "admin.ts", "none", "/settings", { savePushSubscriptionAction: "Enable browser notifications", deletePushSubscriptionAction: "Disable browser notifications" }),
  ...group("Notifications", "notifications.ts", "none", "/notifications", { markReadAction: "Mark notifications read" }),
  ...group("Session", "auth.ts", "none", "/dashboard", { logoutAction: "Sign out of this session" }),
  ...group("Backup", "/api/export", "none", "/settings", { exportData: "Review and download a data backup" }),
  ...group("Reports", "insights.ts", "none", "/reports", { dailyReport: "View the daily report" }),
  ...group("Reports", "insights.ts", "none", "/reports/timesheet", { timesheet: "View the timesheet" }),
  ...group("Reports", "insights.ts", "none", "/reports/scorecard", { teamScorecard: "View the team scorecard" }),
  ...group("Reports", "insights.ts", "project", "/projects", { projectReport: "View a project report and baselines" }),
  ...group("Audit", "insights.ts", "none", "/audit", { auditLog: "View the audit log" }),
  ...group("Workload", "insights.ts", "none", "/workload", { workload: "View workload and capacity" }),
];

export function handoffFor(operation: string, targetId?: string): Handoff {
  const capability = capabilities.find(c => c.id === operation);
  if (!capability) throw new Error("This operation is not supported by the assistant.");
  if ((capability.target !== "none" && capability.target !== "calendar" || targetId) && !/^[a-f\d]{24}$/i.test(targetId ?? "")) {
    throw new Error(`Choose the ${capability.target} first. Use its resolved ID, not a name.`);
  }
  const destination = capability.target === "calendar" ? (targetId ? `/users/${targetId}` : "/settings") : capability.target === "none" ? capability.href : `${capability.href}/${targetId}`;
  return handoffSchema.parse({
    operation, title: capability.title,
    href: capability.area === "Task time (Time tab)" ? `${destination}?tab=time` : destination,
    instructions: `Open the existing ${capability.area.toLowerCase()} controls to review and finish this operation. No change has been made by the assistant.`,
  });
}
