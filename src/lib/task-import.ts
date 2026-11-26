import type { z } from "zod";
import type { itemSchema } from "./validation";

export const TASK_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const TASK_IMPORT_MAX_ROWS = 200;
export const TASK_IMPORT_HEADERS = ["Title", "Sprint", "Assignee Username", "Estimate Hours", "Development Start", "Development Finish", "Description", "Priority", "QA Required", "Origin", "Requested By", "Requested At"] as const;
export type ImportRow = {
  row: number; title: string; sprint: string; assigneeUsername: string; estimateHours: number;
  plannedStartDate: string; plannedFinishDate: string; description: string;
  priority: "low" | "medium" | "high" | "critical"; qaRequired: boolean;
  origin: "original" | "late_stakeholder" | "late_missed"; requestedBy?: string; requestedAt?: string;
};
export type ImportIssue = { row?: number; field: string; message: string };
export type ResolvedImportRow = { row: number; sprint: string; assigneeUsername: string; input: z.output<typeof itemSchema> };
export type ImportAssistant = { conversationId: string; commandId: string };
export type ImportPreview = { id: string; projectId: string; projectName: string; expiresAt: string; rows: ResolvedImportRow[] };
export type ImportReceipt = { id: string; projectId: string; count: number; itemIds: string[]; href: string };
export type TemplateReferences = { projectName: string; sprints: { name: string; developmentDates: string[] }[]; developers: { username: string; name: string }[] };

export class ImportValidationError extends Error {
  constructor(public readonly issues: ImportIssue[]) {
    super(issues.map(issue => `${issue.row ? `Row ${issue.row}: ` : ""}${issue.field}: ${issue.message}`).join("\n"));
  }
}
