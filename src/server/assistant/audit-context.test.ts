// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/server/models", () => ({ AuditLog: { create: m.create }, Activity: {}, Notification: {} }));
vi.mock("@/server/push", () => ({ sendPush: vi.fn() }));
vi.mock("@/server/planning-transaction", () => ({ deferPlanningEffect: vi.fn() }));
import { audit } from "@/server/audit";
import { withAssistantAudit } from "./audit-context";
beforeEach(() => vi.clearAllMocks());

it("links the original business audit to its assistant command without changing the business payload", async () => {
  await withAssistantAudit("command-a", () => audit("admin", "project", "project-a", "create", null, { name: "Demo" }));
  expect(m.create).toHaveBeenCalledWith({ actorId: "admin", entity: "project", entityId: "project-a", action: "create", before: null, after: { name: "Demo" }, assistantCommandId: "command-a" });
});
it("does not attach one request's command to another request or an ordinary form action", async () => {
  await Promise.all([
    withAssistantAudit("command-a", async () => { await Promise.resolve(); await audit("admin-a", "project", "a", "create"); }),
    withAssistantAudit("command-b", () => audit("admin-b", "project", "b", "create")),
  ]);
  const rows = m.create.mock.calls.map(([row]) => row);
  expect(rows.find(row => row.actorId === "admin-a").assistantCommandId).toBe("command-a");
  expect(rows.find(row => row.actorId === "admin-b").assistantCommandId).toBe("command-b");
  m.create.mockClear(); await audit("admin", "project", "ordinary", "update");
  expect(m.create.mock.calls[0][0]).not.toHaveProperty("assistantCommandId");
});
