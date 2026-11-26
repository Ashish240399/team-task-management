// @vitest-environment node
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { TaskImportDraft } from "./models";
it("does not synthesize an Assistant reference on an ordinary project import", () => {
  const draft = new TaskImportDraft({ _id: "draft", ownerId: "admin", sessionHash: "session", projectId: "project", status: "pending", fingerprint: "hash", expiresAt: new Date(), retainedUntil: new Date(), rows: [{ title: "Task" }] });
  expect(draft.toObject().assistant).toBeUndefined();
});
