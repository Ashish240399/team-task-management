// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./discard", () => ({ discardAssistantImports: vi.fn() }));
const m = vi.hoisted(() => ({ get: vi.fn(), conversationExists: vi.fn(), conversationUpdate: vi.fn(), commandUpdate: vi.fn() }));
vi.mock("@/server/assistant/command-repository", () => ({ commandRepository: { get: m.get } }));
vi.mock("@/server/assistant/models", () => ({ AssistantConversation: { exists: m.conversationExists, updateOne: m.conversationUpdate }, AssistantCommand: { updateOne: m.commandUpdate } }));
import { importAssistantAdapter } from "./assistant";
const identity = { userId: "admin", sessionHash: "session" }; const projectId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const reference = { conversationId: "bbbbbbbbbbbbbbbbbbbbbbbb", commandId: "11111111-1111-4111-8111-111111111111" };
let command: Record<string, unknown>;
beforeEach(() => {
  vi.resetAllMocks(); command = { id: reference.commandId, ownerId: "admin", sessionHash: "session", conversationId: reference.conversationId, operation: "importTasksFromXlsx", browser: "xlsx", status: "awaiting_browser", fields: { projectId }, expiresAt: "2100-01-01T00:00:00Z", revision: 1 };
  m.get.mockImplementation(async () => command); m.conversationExists.mockResolvedValue({ _id: reference.conversationId }); m.conversationUpdate.mockResolvedValue({ modifiedCount: 1 }); m.commandUpdate.mockResolvedValue({ modifiedCount: 1 });
});
it("requires an owned, unexpired XLSX command for the selected project", async () => {
  const adapter = importAssistantAdapter(identity); await adapter.assertAssistant(reference, projectId);
  expect(m.commandUpdate).not.toHaveBeenCalled();
  command.fields = { projectId: "other" }; await expect(adapter.assertAssistant(reference, projectId)).rejects.toThrow(/command/i);
});
it.each(["owner", "session", "status", "expiry", "operation", "conversation"])("rejects a mismatched %s before allowing an import", async kind => {
  if (kind === "owner") command.ownerId = "other"; if (kind === "session") command.sessionHash = "other"; if (kind === "status") command.status = "succeeded"; if (kind === "expiry") command.expiresAt = "2000-01-01T00:00:00Z"; if (kind === "operation") command.operation = "exportData"; if (kind === "conversation") m.conversationExists.mockResolvedValue(null);
  await expect(importAssistantAdapter(identity).assertAssistant(reference, projectId)).rejects.toThrow(); expect(m.commandUpdate).not.toHaveBeenCalled();
});
it("records the task count and completion without adding workbook rows to chat", async () => {
  const receipt = { id: "draft", projectId, count: 2, itemIds: ["one", "two"], href: `/projects/${projectId}` };
  await importAssistantAdapter(identity).finishAssistant(reference, receipt);
  const update = m.commandUpdate.mock.calls[0][1]; expect(update.$set["command.status"]).toBe("succeeded"); expect(update.$set["command.result"]).toEqual({ text: "2 tasks imported from XLSX.", href: `/projects/${projectId}` });
  expect(m.conversationUpdate.mock.calls[0][1].$push.messages.text).toBe("2 tasks imported from XLSX."); expect(JSON.stringify(m.conversationUpdate.mock.calls)).not.toMatch(/rows|description|base64/i);
});
it("marks cancellation without a success receipt", async () => {
  await importAssistantAdapter(identity).finishAssistant(reference, null);
  expect(m.commandUpdate.mock.calls[0][1].$set["command.status"]).toBe("cancelled"); expect(m.conversationUpdate.mock.calls[0][1].$push.messages.text).toMatch(/cancelled/i);
});
it("fails completion if chat changed concurrently instead of reporting success", async () => {
  m.conversationUpdate.mockResolvedValue({ modifiedCount: 0 });
  await expect(importAssistantAdapter(identity).finishAssistant(reference, null)).rejects.toThrow(/conversation|chat/i);
});
