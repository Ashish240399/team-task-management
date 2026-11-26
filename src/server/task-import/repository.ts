import "server-only";
import type { ImportDraft, ImportRepository } from "./service";
import { TaskImportDraft } from "./models";

export const importRepository: ImportRepository = {
  async get(id) {
    const doc = await TaskImportDraft.findOne({ _id: id, retainedUntil: { $gt: new Date() } }).lean();
    if (!doc) return null;
    const fields = { ...doc } as unknown as Record<string, unknown>;
    const draftId = String(fields._id); const expiresAt = new Date(fields.expiresAt as Date).toISOString();
    delete fields._id; delete fields.retainedUntil; delete fields.__v;
    return { ...fields, id: draftId, expiresAt } as ImportDraft;
  },
  async save(draft) {
    const { id, expiresAt, ...fields } = draft;
    await TaskImportDraft.replaceOne({ _id: id }, { _id: id, ...fields, expiresAt: new Date(expiresAt), retainedUntil: draft.status === "pending" ? new Date(expiresAt) : new Date(Date.now() + 24 * 60 * 60000) }, { upsert: true });
  },
};
