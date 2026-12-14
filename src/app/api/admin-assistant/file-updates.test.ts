// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { AuditLog, Dependency, Project, Sprint, User, WorkItem } from "@/server/models";
import { raiseDependency, actOnDependency } from "@/server/work";
import { depRows } from "@/server/queries";
import { PATCH, POST } from "./route";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const admin = vi.hoisted(() => ({ id: "111111111111111111111111", name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false, capacityHoursPerDay: 8 }));
vi.mock("@/server/auth", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/auth")>(), adminActor: async () => admin, actor: async () => admin,
}));
vi.mock("@/server/assistant/identity", () => ({
  assistantIdentity: async () => ({ userId: admin.id, sessionHash: "test-session" }), verifyAssistantIdentity: async () => admin,
}));
vi.mock("@/server/assistant/file-input", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/assistant/file-input")>(),
  analyzeFile: async () => ({ summary: "", findings: [
    { title: "Checkout", status: "partial", evidence: "Frontend done, backend pending." },
    { title: "Unknown task", status: "done", evidence: "Completed." },
  ] }),
}));
let db: TestReplSet;
let projectId: string, sprintId: string;
beforeAll(async () => {
  db = await startTestReplSet();
  // Transactions can conflict with background collection/index creation on a fresh database.
  await Promise.all(Object.values(mongoose.models).map(async model => {
    await model.createCollection();
    await model.createIndexes();
  }));
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true");
  vi.stubEnv("OPENAI_API_KEY", "test");
  const project = await Project.create({ name: "Payments", code: "PAY", status: "active", startDate: new Date("2020-01-01"), deadline: new Date("2030-01-01") });
  projectId = project.id;
  const sprint = await Sprint.create({ name: "Delivery", projectId, startDate: "2020-01-01", durationDays: 1, workingDates: ["2020-01-01"], developmentDays: 1, qaDays: 0, deploymentDays: 0 });
  sprintId = sprint.id;
}, 180000);
afterAll(async () => { vi.unstubAllEnvs(); await db?.stop(); });

it("previews a file in chat then applies the matched status once, with an audit record", async () => {
  const item = await WorkItem.create({ projectId, sprintId, title: "Checkout" });
  const form = new FormData();
  form.set("file", new File(["Checkout: Frontend done, backend pending."], "progress.md"));
  form.set("mode", "statuses"); form.set("projectId", projectId); form.set("message", "Update statuses");
  const url = "https://team.invalid/api/admin-assistant";
  const incoming = await POST(new Request(url, { method: "POST", headers: { origin: "https://team.invalid" }, body: form }));
  const preview = await incoming.json();
  expect(preview).toMatchObject({ command: { status: "ready", fields: { updates: [{ itemId: item.id, from: "todo", to: "partial" }] } } });
  expect(preview.messages.at(-1).text).toContain("Unknown task");
  expect(preview.command.display).toContainEqual({ label: "Updates", value: expect.stringContaining("Checkout: To Do → Partial") });
  expect((await WorkItem.findById(item.id))?.status).toBe("todo");
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await PATCH(new Request(url, { method: "PATCH", headers: { origin: "https://team.invalid", "content-type": "application/json" },
      body: JSON.stringify({ conversationId: preview.id, commandId: preview.command.id, revision: preview.command.revision, decision: "confirm" }) }));
    expect(await response.json()).toMatchObject({ conversation: { command: { status: "succeeded" } } });
  }
  expect(await WorkItem.findById(item.id)).toMatchObject({ status: "partial", completedAt: null });
  expect(await AuditLog.countDocuments({ entityId: item.id, assistantCommandId: preview.command.id })).toBe(1);
});

it("shows an external name and lets the developer track delivery and unblock their task", async () => {
  const person = await User.create({ name: "Dev", username: "dev", passwordHash: "fixture", passwordEnc: "fixture" });
  const developer = { ...admin, id: person.id, name: "Dev", roles: ["member"], isAdmin: false };
  await Project.updateOne({ _id: projectId }, { $push: { memberIds: person._id } });
  const task = await WorkItem.create({ projectId, sprintId, title: "Deploy", assigneeId: person.id });
  const dep = await raiseDependency(developer, task.id, { externalProviderName: "Priya, DevOps", description: "Staging access", keepWorking: false });
  expect((await depRows({ _id: dep._id }))[0]).toMatchObject({ providerId: null, providerName: "Priya, DevOps" });
  expect((await WorkItem.findById(task.id))?.status).toBe("blocked");
  await actOnDependency(developer, dep.id, "deliver", "Staging access granted");
  await actOnDependency(developer, dep.id, "resolve");
  expect((await Dependency.findById(dep.id))?.status).toBe("resolved");
  expect((await WorkItem.findById(task.id))?.status).toBe("paused");
});
