import { expect, it } from "vitest";
import { resetAllData } from "./reset-all-data";

type Doc = { roles?: string[] };
function database() {
  const data = new Map<string, Doc[]>([
    ["users", [{ roles: ["admin"] }, { roles: ["member"] }, { roles: ["member", "qa"] }]],
    ["settings", [{}]],
    ["projects", [{}, {}]],
    ["workitems", [{}, {}, {}]],
    ["sessions", [{}, {}]],
    ["auditlogs", [{}]],
    ["assistantconversations", [{}]],
    ["system.views", [{}]],
  ]);
  const matches = (name: string, filter: Record<string, unknown>) => (doc: Doc) =>
    name === "users" && "roles" in filter ? !(doc.roles ?? []).includes("admin") : true;
  const db = {
    listCollections: () => ({ toArray: async () => [...data.keys()].map((name) => ({ name })) }),
    collection: (name: string) => ({
      countDocuments: async (filter: Record<string, unknown> = {}) => (data.get(name) ?? []).filter(matches(name, filter)).length,
      deleteMany: async (filter: Record<string, unknown>) => {
        const docs = data.get(name) ?? [];
        const keep = docs.filter((d) => !matches(name, filter)(d));
        data.set(name, keep);
        return { deletedCount: docs.length - keep.length };
      },
    }),
  };
  return { db, data };
}

it("dry run reports what would be deleted and deletes nothing", async () => {
  const { db, data } = database();
  const rows = await resetAllData(db);
  expect(rows.find((r) => r.collection === "users")).toEqual({ collection: "users", count: 3, deleted: 0, kept: 1 });
  expect(rows.find((r) => r.collection === "projects")).toEqual({ collection: "projects", count: 2, deleted: 0, kept: 0 });
  expect(data.get("projects")).toHaveLength(2);
  expect(data.get("users")).toHaveLength(3);
});

it("when confirmed, keeps only admin users and settings", async () => {
  const { db, data } = database();
  await resetAllData(db, true);
  expect(data.get("users")).toEqual([{ roles: ["admin"] }]);
  expect(data.get("settings")).toHaveLength(1);
  for (const name of ["projects", "workitems", "sessions", "auditlogs", "assistantconversations"]) expect(data.get(name)).toHaveLength(0);
  expect(data.get("system.views")).toHaveLength(1);
});
