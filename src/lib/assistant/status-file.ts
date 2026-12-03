import { z } from "zod";
import { STATUSES } from "@/lib/domain/workflow";

export const FILE_BYTES = 2 * 1024 * 1024;
export const FILE_ACCEPT = ".md,.markdown,.pdf,.xls,.xlsx";
export const MAX_FILE_TASKS = 30;
const id = z.string().regex(/^[a-f\d]{24}$/i);
const title = z.string().trim().min(1).max(200);
const evidence = z.string().trim().min(1).max(300);
export const fileFindingSchema = z.object({ title, status: z.enum(STATUSES).nullable(), evidence });
export type FileFinding = z.infer<typeof fileFindingSchema>;
export const statusUpdateSchema = z.object({
  itemId: id, title, from: z.enum(STATUSES), to: z.enum(STATUSES), evidence,
}).strict();
export const fileUpdatesSchema = z.object({
  projectId: id, updates: z.array(statusUpdateSchema).min(1).max(MAX_FILE_TASKS),
}).strict();
export type FileUpdate = z.infer<typeof statusUpdateSchema>;
