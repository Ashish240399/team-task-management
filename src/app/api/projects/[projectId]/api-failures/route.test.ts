// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const session = vi.hoisted(() => ({ user: null as null | { id: string; roles: string[]; isAdmin: boolean } }));
vi.mock("@/server/auth", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/server/auth")>()), getCurrentUser: async () => session.user }));
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { Project } from "@/server/models";
import { ApiFailure, ApiFailureReceipt, ensureApiFailureCollections } from "@/server/api-failures/models";
import { recordApiFailure } from "@/server/api-failures/store";
import { GET as list } from "./route";
import { DELETE as remove, GET as detail, PATCH as complete } from "./[failureId]/route";
import { AuditLog } from "@/server/models";

const dev = new Types.ObjectId().toHexString();
const users = {
  admin: { id: new Types.ObjectId().toHexString(), roles: ["admin"], isAdmin: true },
  developer: { id: dev, roles: ["member"], isAdmin: false },
  outsider: { id: new Types.ObjectId().toHexString(), roles: ["member"], isAdmin: false },
  qaOnly: { id: dev, roles: ["qa"], isAdmin: false },
  productManager: { id: dev, roles: ["product_manager"], isAdmin: false },
};
let replSet: TestReplSet;
let projectId: string;
let otherProjectId: string;

beforeAll(async () => {
  replSet = await startTestReplSet();
  await ensureApiFailureCollections();
  const base = { startDate: new Date("2026-11-01"), deadline: new Date("2027-03-01") };
  projectId = (await Project.create({ ...base, name: "Orders", code: "ORD", memberIds: [dev] }))._id.toString();
  otherProjectId = (await Project.create({ ...base, name: "Billing", code: "BIL", memberIds: [dev] }))._id.toString();
}, 180_000);
afterAll(async () => { await replSet?.stop(); });
beforeEach(async () => {
  session.user = users.developer;
  await Promise.all([ApiFailure.deleteMany({}), ApiFailureReceipt.deleteMany({}), Project.updateOne({ _id: projectId }, { memberIds: [dev] })]);
});

const seed = (target = projectId, environment = "staging", minutesAgo = 5, requestId?: string) => recordApiFailure({ projectId: target, environment }, {
  eventId: randomUUID(), ...(requestId ? { requestId } : {}), occurredAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(), durationMs: 12,
  request: { method: "GET", route: "/api/orders", body: { page: 1 } }, response: { statusCode: 500, body: { code: "BOOM" } },
}).then((r) => r.id);
const getList = (query = "", target = projectId) => list(new Request(`https://teamtrack.test/api/projects/${target}/api-failures${query}`), { params: Promise.resolve({ projectId: target }) });
const getDetail = (failureId: string, target = projectId) => detail(new Request(`https://teamtrack.test/api/projects/${target}/api-failures/${failureId}`), { params: Promise.resolve({ projectId: target, failureId }) });
const privateNoStore = (response: Response) => expect(response.headers.get("cache-control")).toBe("private, no-store");

describe("access", () => {
  it("answers 401 without a session", async () => {
    session.user = null;
    expect((await getList()).status).toBe(401);
    expect((await getDetail(await seed())).status).toBe(401);
  });

  it("lets admins and assigned developers read the list and details", async () => {
    const id = await seed();
    for (const user of [users.admin, users.developer]) {
      session.user = user;
      const response = await getList();
      expect(response.status).toBe(200);
      privateNoStore(response);
      expect((await response.json()).items.map((i: { id: string }) => i.id)).toEqual([id]);
      const one = await getDetail(id);
      expect(one.status).toBe(200);
      privateNoStore(one);
    }
  });

  it("answers 404 to non-members, QA-only users and Product Managers", async () => {
    const id = await seed();
    for (const user of [users.outsider, users.qaOnly, users.productManager]) {
      session.user = user;
      expect((await getList()).status).toBe(404);
      expect((await getDetail(id)).status).toBe(404);
    }
  });

  it("re-checks membership on every request", async () => {
    const id = await seed();
    expect((await getList()).status).toBe(200);
    await Project.updateOne({ _id: projectId }, { memberIds: [] });
    expect((await getList()).status).toBe(404);
    expect((await getDetail(id)).status).toBe(404);
  });

  it("answers 404 for a missing or malformed project", async () => {
    expect((await getList("", new Types.ObjectId().toHexString())).status).toBe(404);
    expect((await getList("", "not-a-project")).status).toBe(404);
  });

  it("hides a failure that belongs to another project the user can see", async () => {
    const theirs = await seed(otherProjectId);
    expect((await getDetail(theirs)).status).toBe(404);
    expect((await getDetail(theirs, otherProjectId)).status).toBe(200);
  });
});

describe("list", () => {
  it("filters by environment and status and pages with the cursor", async () => {
    for (let i = 0; i < 26; i++) await seed(projectId, "staging", i + 1);
    const prod = await seed(projectId, "production", 100);
    const first = await (await getList()).json();
    expect(first.items).toHaveLength(25);
    expect(first.environments).toEqual(["production", "staging"]);
    const second = await (await getList(`?cursor=${first.nextCursor}`)).json();
    expect(second.items.map((i: { id: string }) => i.id).at(-1)).toBe(prod);
    expect(second.nextCursor).toBeNull();
    expect((await (await getList("?environment=production")).json()).items.map((i: { id: string }) => i.id)).toEqual([prod]);
    expect((await (await getList("?status=completed")).json()).items).toEqual([]);
  });

  it("never includes bodies in list rows", async () => {
    await seed();
    const [row] = (await (await getList()).json()).items;
    expect(Object.keys(row).sort()).toEqual(["completedAt", "durationMs", "environment", "expiresAt", "id", "method", "occurredAt", "route", "statusCode"]);
  });

  it("answers 400 for an invalid status, environment or cursor once access is granted", async () => {
    for (const query of ["?status=all", "?environment=Prod", "?environment=", "?cursor=%%%"]) {
      const response = await getList(query);
      expect(response.status, query).toBe(400);
      privateNoStore(response);
    }
    session.user = users.outsider;
    expect((await getList("?status=all")).status).toBe(404);
  });
});

describe("detail", () => {
  it("returns the bodies and request ID of one failure", async () => {
    const id = await seed(projectId, "staging", 5, "req_detail");
    expect(await (await getDetail(id)).json()).toMatchObject({ id, requestId: "req_detail", method: "GET", route: "/api/orders", statusCode: 500, requestBody: { page: 1 }, responseBody: { code: "BOOM" } });
  });

  it("answers 404 for a missing, expired or malformed failure ID", async () => {
    const id = await seed();
    await ApiFailure.updateOne({ _id: id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await getDetail(id)).status).toBe(404);
    expect((await getDetail(new Types.ObjectId().toHexString())).status).toBe(404);
    expect((await getDetail("nope")).status).toBe(404);
  });
});

const ORIGIN = "https://teamtrack.test";
const patch = (failureId: string, headers: Record<string, string> = { origin: ORIGIN }, target = projectId) =>
  complete(new Request(`${ORIGIN}/api/projects/${target}/api-failures/${failureId}`, { method: "PATCH", headers }), { params: Promise.resolve({ projectId: target, failureId }) });

describe("mark completed", () => {

  it("completes an open failure for admins and assigned developers and moves it to Completed", async () => {
    for (const user of [users.admin, users.developer]) {
      session.user = user;
      const id = await seed();
      const before = Date.now();
      const response = await patch(id);
      expect(response.status).toBe(200);
      privateNoStore(response);
      const body = await response.json();
      expect(Object.keys(body).sort()).toEqual(["completedAt", "expiresAt"]);
      expect(new Date(body.completedAt).getTime()).toBeGreaterThanOrEqual(before);
      expect(new Date(body.expiresAt).getTime() - new Date(body.completedAt).getTime()).toBe(3 * 24 * 3600_000);
      expect((await (await getList()).json()).items.map((i: { id: string }) => i.id)).not.toContain(id);
      expect((await (await getList("?status=completed")).json()).items.map((i: { id: string }) => i.id)).toContain(id);
      expect((await ApiFailure.findById(id).lean())!.completedById!.toString()).toBe(user.id);
    }
  });

  it("returns the first completion when completed again", async () => {
    const id = await seed();
    const first = await (await patch(id)).json();
    await new Promise((resolve) => setTimeout(resolve, 25)); // a later click must not move the deadline
    session.user = users.admin;
    expect(await (await patch(id)).json()).toEqual(first);
  });

  it("answers 401 without a session, even with an ingest bearer key", async () => {
    session.user = null;
    const id = await seed();
    expect((await patch(id, { origin: ORIGIN, authorization: `Bearer ${"k".repeat(43)}` })).status).toBe(401);
    expect((await ApiFailure.findById(id).lean())!.completedAt).toBeNull();
  });

  it("answers 403 for a missing or cross-site origin before touching the failure", async () => {
    const id = await seed();
    for (const headers of [{}, { origin: "https://evil.test" }, { origin: ORIGIN, "sec-fetch-site": "cross-site" }]) {
      const response = await patch(id, headers as Record<string, string>);
      expect(response.status).toBe(403);
      privateNoStore(response);
    }
    expect((await ApiFailure.findById(id).lean())!.completedAt).toBeNull();
  });

  it("answers 404 to users who cannot read the project's failures, including after membership is revoked", async () => {
    const id = await seed();
    for (const user of [users.outsider, users.qaOnly, users.productManager]) {
      session.user = user;
      expect((await patch(id)).status).toBe(404);
    }
    session.user = users.developer;
    await Project.updateOne({ _id: projectId }, { memberIds: [] });
    expect((await patch(id)).status).toBe(404);
    expect((await ApiFailure.findById(id).lean())!.completedAt).toBeNull();
  });

  it("answers 404 for a cross-project, missing, malformed or expired failure", async () => {
    const theirs = await seed(otherProjectId);
    expect((await patch(theirs)).status).toBe(404);
    expect((await ApiFailure.findById(theirs).lean())!.completedAt).toBeNull();
    expect((await patch(new Types.ObjectId().toHexString())).status).toBe(404);
    expect((await patch("nope")).status).toBe(404);
    const expired = await seed();
    await ApiFailure.updateOne({ _id: expired }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await patch(expired)).status).toBe(404);
    expect((await ApiFailure.findById(expired).lean())!.completedAt).toBeNull();
  });
});

describe("unexpected database errors", () => {
  const unavailable = async (response: Response) => {
    expect(response.status).toBe(503);
    privateNoStore(response);
    expect(await response.json()).toEqual({ error: "Unavailable." });
  };
  it("answers 503, not a bare 500, when the list, detail or completion fails", async () => {
    const id = await seed();
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(ApiFailure, "find").mockImplementationOnce(() => { throw new Error("socket closed"); });
    await unavailable(await getList());
    vi.spyOn(ApiFailure, "findOne").mockImplementationOnce(() => { throw new Error("socket closed"); });
    await unavailable(await getDetail(id));
    vi.spyOn(ApiFailure, "findOneAndUpdate").mockImplementationOnce(() => { throw new Error("socket closed"); });
    await unavailable(await patch(id));
    vi.spyOn(Project, "findById").mockImplementationOnce(() => { throw new Error("socket closed"); });
    await unavailable(await getList());
    expect(silence).toHaveBeenCalledTimes(4);
    vi.restoreAllMocks();
  });
});

describe("admin delete", () => {
  const del = (failureId: string, headers: Record<string, string> = { origin: ORIGIN }, target = projectId) =>
    remove(new Request(`${ORIGIN}/api/projects/${target}/api-failures/${failureId}`, { method: "DELETE", headers }), { params: Promise.resolve({ projectId: target, failureId }) });

  it("lets an admin delete a failure and audits it without its content", async () => {
    session.user = users.admin;
    const id = await seed(projectId, "staging", 5, "req_secretish");
    const response = await del(id);
    expect(response.status).toBe(200);
    privateNoStore(response);
    expect(await response.json()).toEqual({ deleted: true });
    expect(await ApiFailure.findById(id).lean()).toBeNull();
    expect((await (await getList()).json()).items).toEqual([]);
    const entry = await AuditLog.findOne({ entity: "api_failure", entityId: id }).lean();
    expect(entry).toMatchObject({ actorId: new Types.ObjectId(users.admin.id), action: "delete" });
    expect(JSON.stringify(entry)).not.toMatch(/req_secretish|BOOM|page/);
  });

  it("refuses assigned developers with 403 and everyone else without access with 404", async () => {
    const id = await seed();
    session.user = users.developer;
    const refused = await del(id);
    expect(refused.status).toBe(403);
    privateNoStore(refused);
    for (const user of [users.outsider, users.qaOnly, users.productManager]) {
      session.user = user;
      expect((await del(id)).status).toBe(404);
    }
    expect(await ApiFailure.findById(id).lean()).not.toBeNull();
  });

  it("answers 401 without a session and 403 for a cross-site request", async () => {
    const id = await seed();
    session.user = null;
    expect((await del(id)).status).toBe(401);
    session.user = users.admin;
    expect((await del(id, { origin: "https://evil.test" })).status).toBe(403);
    expect(await ApiFailure.findById(id).lean()).not.toBeNull();
  });

  it("answers 404 for a missing, cross-project or already deleted failure", async () => {
    session.user = users.admin;
    const theirs = await seed(otherProjectId);
    expect((await del(theirs)).status).toBe(404);
    expect(await ApiFailure.findById(theirs).lean()).not.toBeNull();
    expect((await del(new Types.ObjectId().toHexString())).status).toBe(404);
    const id = await seed();
    expect((await del(id)).status).toBe(200);
    expect((await del(id)).status).toBe(404);
  });
});
