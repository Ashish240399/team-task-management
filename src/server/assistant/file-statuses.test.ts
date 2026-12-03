// @vitest-environment node
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ find: vi.fn(), override: vi.fn(), refresh: vi.fn() }));
vi.mock("@/server/models", () => ({ WorkItem: { find: mocks.find } }));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: (_id: string, fn: () => Promise<unknown>) => fn() }));
vi.mock("@/server/auth", () => ({ adminActor: async () => ({ isAdmin: true }), UserError: class extends Error {} }));
vi.mock("@/server/work", () => ({ overrideStatus: mocks.override }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
import { fileStatusOperation, matchFileTasks } from "./file-statuses";

const id = "123456789012345678901234";
const projectId = "abcdefabcdefabcdefabcdef";
const task = { id, title: "Checkout API", status: "todo" as const, proposed: false, parent: false };
const finding = { title: "  checkout   API  ", status: "partial" as const, evidence: "One endpoint is still pending." };
const patch = { projectId, updates: [{ itemId: id, title: task.title, from: "todo", to: "partial", evidence: finding.evidence }] };
it("matches a unique normalized title and explains skipped updates", () => {
  expect(matchFileTasks([finding], [task]).updates).toEqual(patch.updates);
  for (const [input, reason] of [
    [[], "no matching"], [[task, task], "multiple tasks"], [[{ ...task, parent: true }], "subtasks"],
    [[{ ...task, proposed: true }], "approval"], [[{ ...task, status: "partial" as const }], "already Partial"],
  ] as const) {
    expect(matchFileTasks([finding], [...input])).toEqual({ updates: [], skipped: [expect.stringContaining(reason)] });
  }
  expect(matchFileTasks([finding, { ...finding, status: "done" }], [task]).updates).toEqual([]);
});
it("rechecks the project, title and current status before invoking the audited override", async () => {
  const row = { ...task, _id: id, isProposed: false };
  mocks.find.mockReturnValueOnce({ lean: async () => [{ ...row, status: "paused" }] });
  expect(await fileStatusOperation.execute!(patch)).toMatchObject({ ok: false });
  expect(mocks.override).not.toHaveBeenCalled();
  mocks.find.mockReturnValueOnce({ lean: async () => [row] });
  expect(await fileStatusOperation.execute!(patch)).toMatchObject({ ok: true });
  expect(mocks.find).toHaveBeenLastCalledWith({ projectId }, expect.anything());
  expect(mocks.override).toHaveBeenCalledExactlyOnceWith({ isAdmin: true }, id, "partial", finding.evidence);
});
