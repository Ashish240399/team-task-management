import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withAssistantAudit } from "@/server/assistant/audit-context";
import type { ActionResult } from "@/server/action";
import { ImportValidationError, TASK_IMPORT_MAX_ROWS, type ImportAssistant, type ImportPreview, type ImportReceipt, type ImportRow, type ResolvedImportRow } from "@/lib/task-import";

export class ImportError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}
export type ImportDraft = {
  id: string; ownerId: string; sessionHash: string; projectId: string; expiresAt: string;
  fingerprint: string; rows?: ImportRow[]; status: "pending" | "succeeded" | "cancelled";
  receipt?: ImportReceipt; assistant?: ImportAssistant;
};
export type ImportRepository = { get(id: string): Promise<ImportDraft | null>; save(draft: ImportDraft): Promise<void> };
type Dependencies = {
  identity(): { userId: string; sessionHash: string };
  authorize(): Promise<{ name: string }>;
  repository: ImportRepository;
  now?: () => number;
  inspect(projectId: string, rows: ImportRow[]): Promise<{ fingerprint: string; projectName: string; rows: ResolvedImportRow[] }>;
  transaction<T>(projectId: string, work: () => Promise<T>): Promise<T>;
  create(projectId: string, input: ResolvedImportRow["input"]): Promise<ActionResult<{ id: string }>>;
  assertAssistant?(assistant: ImportAssistant, projectId: string): Promise<void>;
  finishAssistant?(assistant: ImportAssistant, receipt: ImportReceipt | null): Promise<void>;
};
const projectSchema = z.string().regex(/^[a-f\d]{24}$/i);
export function createTaskImportService(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  async function owned(id: string) {
    await deps.authorize();
    const draft = await deps.repository.get(id); const identity = deps.identity();
    if (!draft || draft.ownerId !== identity.userId || draft.sessionHash !== identity.sessionHash) throw new ImportError("This import is unavailable for your session.", 404);
    return draft;
  }
  function assertPending(draft: ImportDraft) {
    if (draft.status !== "pending") throw new ImportError(`This import was ${draft.status}. Upload a new workbook to start again.`, 409);
    if (!Number.isFinite(Date.parse(draft.expiresAt)) || Date.parse(draft.expiresAt) <= now()) throw new ImportError("This import preview expired. Upload the workbook again to review it.", 409);
  }
  return {
    async preview(projectId: string, rows: ImportRow[], assistant?: ImportAssistant): Promise<ImportPreview> {
      const admin = await deps.authorize(); projectSchema.parse(projectId);
      if (!rows.length || rows.length > TASK_IMPORT_MAX_ROWS) throw new ImportError("Import between 1 and 200 tasks at a time.");
      if (assistant) { if (!deps.assertAssistant) throw new ImportError("Assistant import is unavailable."); await deps.assertAssistant(assistant, projectId); }
      const normalized = rows.map(row => ({ ...row, requestedBy: row.requestedBy ?? admin.name, requestedAt: row.requestedAt ?? new Date(now()).toISOString() }));
      const context = await deps.inspect(projectId, normalized);
      await deps.authorize();
      const id = randomUUID(); const expiresAt = new Date(now() + 10 * 60000).toISOString(); const identity = deps.identity();
      await deps.repository.save({ id, ownerId: identity.userId, sessionHash: identity.sessionHash, projectId, expiresAt, fingerprint: context.fingerprint, rows: normalized, status: "pending", ...(assistant ? { assistant } : {}) });
      return { id, projectId, projectName: context.projectName, expiresAt, rows: context.rows };
    },
    async confirm(id: string): Promise<ImportReceipt> {
      const initial = await owned(id);
      if (initial.status === "succeeded" && initial.receipt) return initial.receipt;
      assertPending(initial);
      return deps.transaction(initial.projectId, async () => {
        const draft = await owned(id);
        if (draft.status === "succeeded" && draft.receipt) return draft.receipt;
        assertPending(draft);
        if (draft.assistant) await deps.assertAssistant?.(draft.assistant, draft.projectId);
        if (!draft.rows?.length) throw new ImportError("This import preview has no tasks. Upload the workbook again.", 409);
        const context = await deps.inspect(draft.projectId, draft.rows);
        if (context.fingerprint !== draft.fingerprint) throw new ImportError("Project planning records changed. Upload the workbook again and review a fresh preview.", 409);
        const itemIds: string[] = [];
        for (const row of context.rows) {
          const result = draft.assistant
            ? await withAssistantAudit(draft.assistant.commandId, () => deps.create(draft.projectId, row.input))
            : await deps.create(draft.projectId, row.input);
          if (!result.ok) throw new ImportValidationError([{ row: row.row, field: "Task", message: result.error }]);
          itemIds.push(result.data.id);
        }
        await deps.authorize();
        const receipt = { id: draft.id, projectId: draft.projectId, count: itemIds.length, itemIds, href: `/projects/${draft.projectId}` };
        draft.status = "succeeded"; draft.receipt = receipt; delete draft.rows;
        await deps.repository.save(draft);
        if (draft.assistant) await deps.finishAssistant?.(draft.assistant, receipt);
        return receipt;
      });
    },
    async cancel(id: string) {
      const initial = await owned(id);
      return deps.transaction(initial.projectId, async () => {
        const draft = await owned(id);
        if (draft.status === "succeeded") throw new ImportError("This import has already completed.", 409);
        if (draft.status === "cancelled") return;
        draft.status = "cancelled"; delete draft.rows;
        await deps.repository.save(draft);
        if (draft.assistant) await deps.finishAssistant?.(draft.assistant, null);
      });
    },
  };
}
