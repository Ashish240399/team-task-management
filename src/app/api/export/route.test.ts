// @vitest-environment node
import { expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ collection: vi.fn() }));
vi.mock("mongoose", () => ({ default: { connection: { db: { listCollections: () => ({ toArray: async () => ["users", "projects", "sessions", "pushsubscriptions", "assistantconversations", "assistantratelimits", "assistantcheckpoints"].map(name => ({ name })) }), collection: m.collection } } } }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ getCurrentUser: async () => ({ id: "admin", isAdmin: true }) }));
vi.mock("@/server/audit", () => ({ audit: vi.fn() }));
import { GET } from "./route";
it("excludes assistant transcripts and checkpoint internals from the actual export", async () => {
  m.collection.mockImplementation((name: string) => ({ find: (_filter: unknown, options: unknown) => ({ toArray: async () => [{ name, options }] }) }));
  const response = await GET();
  const body = await response.json();
  expect(Object.keys(body.data)).toEqual(["projects", "users"]);
  expect(body.data.users[0].options).toEqual({ projection: { passwordHash: 0, passwordEnc: 0 } });
});
