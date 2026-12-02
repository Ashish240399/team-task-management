// @vitest-environment node
import { expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ collection: vi.fn(), current: vi.fn(async (): Promise<{ id: string; isAdmin: boolean } | null> => ({ id: "admin", isAdmin: true })) }));
vi.mock("mongoose", () => ({ default: { connection: { db: { listCollections: () => ({ toArray: async () => ["users", "projects", "sessions", "pushsubscriptions", "assistantconversations", "assistantratelimits", "assistantcheckpoints", "taskimportdrafts", "api_failures", "api_failure_receipts"].map(name => ({ name })) }), collection: m.collection } } } }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ getCurrentUser: m.current }));
vi.mock("@/server/audit", () => ({ audit: vi.fn() }));
import { GET } from "./route";
it("clears an ended session with 401 while retaining 403 for a signed-in non-admin", async () => {
  m.current.mockResolvedValueOnce(null);
  const response = await GET();
  expect(response.status).toBe(401);
  expect(response.headers.get("set-cookie")).toContain("tt_session=");
  m.current.mockResolvedValueOnce({ id: "member", isAdmin: false });
  expect((await GET()).status).toBe(403);
});
it("excludes assistant transcripts and checkpoint internals from the actual export", async () => {
  m.collection.mockImplementation((name: string) => ({ find: (_filter: unknown, options: unknown) => ({ toArray: async () => [{ name, options }] }) }));
  const response = await GET();
  const body = await response.json();
  expect(Object.keys(body.data)).toEqual(["projects", "users"]);
  expect(body.data.users[0].options).toEqual({ projection: { passwordHash: 0, passwordEnc: 0 } });
});
it("leaves API failure records and delivery receipts out of the backup", async () => {
  m.collection.mockImplementation((name: string) => ({ find: () => ({ toArray: async () => [{ name }] }) }));
  const body = await (await GET()).json();
  expect(body.data).not.toHaveProperty("api_failures");
  expect(body.data).not.toHaveProperty("api_failure_receipts");
  expect(m.collection).not.toHaveBeenCalledWith("api_failures");
  expect(m.collection).not.toHaveBeenCalledWith("api_failure_receipts");
});
