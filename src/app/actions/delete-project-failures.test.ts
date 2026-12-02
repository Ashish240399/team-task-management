// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const who = vi.hoisted(() => ({ user: { id: "", name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false, capacityHoursPerDay: 8 } }));
vi.mock("@/server/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/auth")>();
  return { ...actual, actor: async () => who.user, adminActor: async () => { if (!who.user.isAdmin) throw new actual.UserError("Only the admin can do that."); return who.user; } };
});
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { Project } from "@/server/models";
import { ApiFailure, ApiFailureReceipt, ensureApiFailureCollections } from "@/server/api-failures/models";
import { recordApiFailure } from "@/server/api-failures/store";
import { deleteProjectAction } from "./projects";

let replSet: TestReplSet;
beforeAll(async () => { replSet = await startTestReplSet(); await ensureApiFailureCollections(); who.user.id = new Types.ObjectId().toHexString(); }, 180_000);
afterAll(async () => { await replSet?.stop(); });
beforeEach(() => { who.user.isAdmin = true; who.user.roles = ["admin"]; });

const newProject = async (code: string) => (await Project.create({ name: code, code, startDate: new Date("2026-11-01"), deadline: new Date("2027-03-01") }))._id.toString();
const report = (projectId: string) => recordApiFailure({ projectId, environment: "staging" }, {
  eventId: randomUUID(), occurredAt: new Date(Date.now() - 60_000).toISOString(), durationMs: 3, request: { method: "GET", route: "/x" }, response: { statusCode: 500 },
});
const counts = async (projectId: string) => [await ApiFailure.countDocuments({ projectId: new Types.ObjectId(projectId) }), await ApiFailureReceipt.countDocuments({ projectId: new Types.ObjectId(projectId) })];

it("purges a deleted project's failures and receipts through the real deletion transaction", async () => {
  const doomed = await newProject("GONE");
  const kept = await newProject("KEPT");
  await report(doomed); await report(doomed); await report(kept);
  expect(await deleteProjectAction(doomed)).toMatchObject({ ok: true });
  expect(await Project.exists({ _id: doomed })).toBeNull();
  expect(await counts(doomed)).toEqual([0, 0]);
  expect(await counts(kept)).toEqual([1, 1]);
});

it("purges nothing when the deletion is refused", async () => {
  const project = await newProject("STAY");
  await report(project);
  who.user.isAdmin = false; who.user.roles = ["member"];
  expect(await deleteProjectAction(project)).toMatchObject({ ok: false });
  expect(await counts(project)).toEqual([1, 1]);
});
