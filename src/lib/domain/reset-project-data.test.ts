import { expect, it } from "vitest";
import { resetProjectData } from "./reset-project-data";

function database() {
  const counts = new Map([["projects", 2], ["sprints", 4], ["workitems", 12], ["users", 3], ["settings", 1], ["sessions", 2], ["leaves", 4], ["auditlogs", 6], ["pushsubscriptions", 2]]);
  const deleted: string[] = [];
  return { counts, deleted, db: { collection: (name: string) => ({ countDocuments: async () => counts.get(name) ?? 0, deleteMany: async () => { deleted.push(name); const deletedCount = counts.get(name) ?? 0; counts.set(name, 0); return { deletedCount }; } }) } };
}
it("defaults to a dry run without deleting dummy work", async () => {
  const { db, counts, deleted } = database();
  const result = await resetProjectData(db);
  expect(result.find((r) => r.collection === "workitems")).toEqual({ collection: "workitems", count: 12, deleted: 0 });
  expect(deleted).toEqual([]);
  expect(counts.get("projects")).toBe(2);
});
it("clears only project/work collections when explicitly confirmed", async () => {
  const { db, counts, deleted } = database();
  await resetProjectData(db, true);
  expect(counts.get("projects")).toBe(0);
  expect(counts.get("sprints")).toBe(0);
  expect(counts.get("workitems")).toBe(0);
  expect(deleted).toContain("notifications");
  for (const [name, count] of [["users", 3], ["settings", 1], ["sessions", 2], ["leaves", 4], ["auditlogs", 6], ["pushsubscriptions", 2]] as const) expect(counts.get(name)).toBe(count);
});
