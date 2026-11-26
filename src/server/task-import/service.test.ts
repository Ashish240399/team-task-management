// @vitest-environment node
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { currentAssistantCommandId } from "@/server/assistant/audit-context";
import { createTaskImportService, type ImportDraft, type ImportRepository } from "./service";
import type { ImportRow } from "@/lib/task-import";
const projectId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const source: ImportRow = { row: 2, title: "Login", sprint: "Sprint 1", assigneeUsername: "dev", estimateHours: 2, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-11-30", description: "", priority: "medium", qaRequired: true, origin: "original" };
function harness() {
  const auditCommands: (string | undefined)[] = [];
  let drafts = new Map<string, ImportDraft>(); let created: string[] = []; let fingerprint = "original"; let now = Date.parse("2026-11-26T08:00:00Z"); let identity = { userId: "admin", sessionHash: "session" }; let failTitle = ""; let authorized = true;
  const repo: ImportRepository = {
    get: async id => structuredClone(drafts.get(id) ?? null),
    save: async draft => { drafts.set(draft.id, structuredClone(draft)); },
  };
  let queue = Promise.resolve();
  const service = createTaskImportService({
    identity: () => identity,
    assertAssistant: async () => undefined,
    finishAssistant: async () => undefined,
    authorize: async () => { if (!authorized) throw new Error("Unauthorized"); return { name: "Admin" }; },
    repository: repo, now: () => now,
    inspect: async (_projectId, rows) => ({ fingerprint, projectName: "Demo", rows: rows.map(row => ({ row: row.row, sprint: row.sprint, assigneeUsername: row.assigneeUsername, input: { title: row.title, description: row.description, sprintId: "bbbbbbbbbbbbbbbbbbbbbbbb", assigneeId: "cccccccccccccccccccccccc", estimateHours: row.estimateHours, plannedStartDate: row.plannedStartDate, plannedFinishDate: row.plannedFinishDate, priority: row.priority, qaRequired: row.qaRequired, origin: row.origin, requestedBy: row.requestedBy, requestedAt: row.requestedAt, rescheduleSubtasks: false } })) }),
    transaction: async (_projectId, work) => {
      const previous = queue; let release!: () => void; queue = new Promise(resolve => { release = resolve; }); await previous;
      const beforeDrafts = structuredClone(drafts); const beforeCreated = [...created];
      try { return await work(); } catch (error) { drafts = beforeDrafts; created = beforeCreated; throw error; } finally { release(); }
    },
    create: async (_projectId, input) => { if (input.title === failTitle) return { ok: false, error: "Capacity changed" }; created.push(input.title); auditCommands.push(currentAssistantCommandId()); return { ok: true, data: { id: `item-${created.length}` } }; },
  });
  return { auditCommands, service, drafts: () => drafts, created: () => created, stale: () => { fingerprint = "changed"; }, expire: () => { now += 11 * 60000; }, foreign: () => { identity = { userId: "other", sessionHash: "other-session" }; }, revoke: () => { authorized = false; }, fail: (title: string) => { failTitle = title; } };
}
it("previews normalized task data without creating any tasks or retaining workbook bytes", async () => {
  const h = harness(); const preview = await h.service.preview(projectId, [source]);
  expect(preview.rows[0]).toMatchObject({ row: 2, input: { title: "Login", requestedBy: "Admin", requestedAt: "2026-11-26T08:00:00.000Z" } });
  expect(h.created()).toEqual([]);
  const stored = h.drafts().get(preview.id)!;
  expect(Object.keys(stored).sort()).toEqual(["expiresAt", "fingerprint", "id", "ownerId", "projectId", "rows", "sessionHash", "status"].sort());
  expect(JSON.stringify(stored)).not.toMatch(/base64|fileName|buffer|PK\u0003/i);
});
it("creates all tasks and removes draft rows on successful confirmation", async () => {
  const h = harness(); const preview = await h.service.preview(projectId, [source, { ...source, row: 3, title: "Profile" }]);
  const receipt = await h.service.confirm(preview.id);
  expect(receipt).toMatchObject({ projectId, count: 2, itemIds: ["item-1", "item-2"], href: `/projects/${projectId}` });
  expect(h.created()).toEqual(["Login", "Profile"]);
  expect(h.drafts().get(preview.id)!.rows).toBeUndefined();
});
it("rolls back earlier tasks when a later original action returns an error", async () => {
  const h = harness(); h.fail("Profile"); const preview = await h.service.preview(projectId, [source, { ...source, row: 3, title: "Profile" }]);
  await expect(h.service.confirm(preview.id)).rejects.toThrow(/row 3.*capacity/i);
  expect(h.created()).toEqual([]); expect(h.drafts().get(preview.id)!.status).toBe("pending");
});
it("repeated and concurrent confirmation returns the recorded result without another task", async () => {
  const h = harness(); const p = await h.service.preview(projectId, [source]);
  const results = await Promise.all([h.service.confirm(p.id), h.service.confirm(p.id)]);
  expect(results[0]).toEqual(results[1]); expect(await h.service.confirm(p.id)).toEqual(results[0]); expect(h.created()).toEqual(["Login"]);
});
it("blocks changes since preview before creating tasks", async () => {
  const h = harness(); const p = await h.service.preview(projectId, [source]); h.stale();
  await expect(h.service.confirm(p.id)).rejects.toThrow(/changed.*upload|upload.*again/i); expect(h.created()).toEqual([]);
});
it("rejects foreign-session drafts, expired previews and revoked authorization", async () => {
  const h = harness(); const p = await h.service.preview(projectId, [source]); h.foreign();
  await expect(h.service.confirm(p.id)).rejects.toThrow(/unavailable/i);
  const e = harness(); const ep = await e.service.preview(projectId, [source]); e.expire();
  await expect(e.service.confirm(ep.id)).rejects.toThrow(/expired/i);
  const r = harness(); const rp = await r.service.preview(projectId, [source]); r.revoke();
  await expect(r.service.confirm(rp.id)).rejects.toThrow(/unauthorized/i);
});
it("cancels a preview, removes its row data and prevents later execution", async () => {
  const h = harness(); const p = await h.service.preview(projectId, [source]); await h.service.cancel(p.id);
  expect(h.drafts().get(p.id)!.rows).toBeUndefined();
  await expect(h.service.confirm(p.id)).rejects.toThrow(/cancelled/i); expect(h.created()).toEqual([]);
});
it("does not accept an empty or oversized normalized batch even if a caller bypasses the workbook parser", async () => {
  const h = harness(); await expect(h.service.preview(projectId, [])).rejects.toThrow(/task/i);
  await expect(h.service.preview(projectId, Array.from({ length: 201 }, () => source))).rejects.toThrow(/200/);
  expect(h.drafts().size).toBe(0);
});

it("correlates original task audit rows with the approved Assistant command", async () => {
  const h = harness(); const commandId = "11111111-1111-4111-8111-111111111111";
  const p = await h.service.preview(projectId, [source], { conversationId: projectId, commandId });
  await h.service.confirm(p.id); expect(h.auditCommands).toEqual([commandId]);
});
