// @vitest-environment node
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ project: vi.fn(), projection: vi.fn(), notify: vi.fn(), audit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withItemPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withDependencyPlanning: async (_: string, fn: () => Promise<unknown>) => fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ adminActor: async () => ({ id: "admin", name: "QA Admin" }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => ({ ok: true, data: await fn() }) }));
vi.mock("@/server/audit", () => ({ notify: mocks.notify, audit: mocks.audit }));
vi.mock("@/server/baseline", () => ({ saveBaseline: vi.fn() }));
vi.mock("@/server/planning", () => ({ getProjection: mocks.projection }));
vi.mock("@/server/models", () => ({ Project: { findById: mocks.project }, User: { find: () => ({ lean: async () => [{ _id: "admin" }] }) }, WorkItem: { bulkWrite: vi.fn() }, Sprint: { find: () => ({ lean: async () => [] }) } }));

import { changeProjectDateAction } from "@/app/actions/projects";
import { persistProjections } from "./jobs";

// BUG-69 regression test: originally failed (expected two alerts, received one).
it("BUG-69: a rescheduled deadline gets its own upcoming-deadline alert", async () => {
  const doc = { id: "p", _id: "p", name: "QA-TEST deadline change", status: "active", health: "on_track", startDate: new Date("2026-11-01T00:00:00Z"), deadline: new Date("2026-11-24T00:00:00Z"), memberIds: ["member"], deadlineNotified: false, dateHistory: [] as unknown[], save: vi.fn(), projectedFinish: null as string | null };
  mocks.project.mockResolvedValue(doc);
  let today = "2026-11-21";
  mocks.projection.mockImplementation(async () => ({ items: {}, projects: { p: { finish: "2026-11-23", health: "on_track" } }, input: { today, projects: [{ id: "p", deadline: doc.deadline.toISOString().slice(0, 10) }] } }));
  const deadlineAlerts = () => mocks.notify.mock.calls.filter((call) => call[1]?.type === "deadline_soon");

  await persistProjections();
  expect(deadlineAlerts()).toHaveLength(1);
  expect(doc.deadlineNotified).toBe(true);

  // Exercise the real date-change action, then the real scheduled job. Only
  // persistence/notification transports are mocked; no live record is touched.
  expect(await changeProjectDateAction("p", { field: "deadline", to: "2026-12-10", reason: "QA-TEST reschedule" })).toMatchObject({ ok: true });
  expect(doc.deadline.toISOString()).toBe("2026-12-10T00:00:00.000Z");
  expect(doc.dateHistory).toHaveLength(1);
  today = "2026-12-07";
  await persistProjections();

  expect(deadlineAlerts()).toHaveLength(2);
  expect(deadlineAlerts()[1][1]).toMatchObject({ type: "deadline_soon", text: expect.stringContaining("2026-12-10") });
});

it("BUG-69: changing only the start date keeps the deadline reminder deduplicated", async () => {
  const doc = { id: "p", _id: "p", name: "QA-TEST start change", status: "active", startDate: new Date("2026-11-01T00:00:00Z"), deadline: new Date("2026-11-24T00:00:00Z"), memberIds: ["member"], deadlineNotified: true, dateHistory: [] as unknown[], save: vi.fn() };
  mocks.project.mockResolvedValue(doc);
  expect(await changeProjectDateAction("p", { field: "startDate", to: "2026-11-05", reason: "QA-TEST start move" })).toMatchObject({ ok: true });
  expect(doc.deadlineNotified).toBe(true);
});
