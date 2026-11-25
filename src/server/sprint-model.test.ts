// @vitest-environment node
import { expect, it } from "vitest";
import { Sprint } from "./models";

const shortDates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
it("persists a valid custom sprint and rejects inconsistent phase snapshots", async () => {
  const input = { projectId: "a".repeat(24), name: "Short", startDate: shortDates[0], workingDates: shortDates, durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 };
  const sprint = new Sprint(input);
  await expect(sprint.validate()).resolves.toBeUndefined();
  expect(sprint.toObject()).toMatchObject({ durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 });
  await expect(new Sprint({ ...input, developmentDays: 5 }).validate()).rejects.toThrow();
  await expect(new Sprint({ ...input, workingDates: [...shortDates].reverse() }).validate()).rejects.toThrow();
});

it("declares project-scoped sprint name uniqueness with case-insensitive collation", () => {
  const nameIndex = Sprint.schema.indexes().find(([keys]) => keys.projectId === 1 && keys.name === 1);
  expect(nameIndex).toEqual([{ projectId: 1, name: 1 }, expect.objectContaining({ unique: true, collation: { locale: "en", strength: 2 } })]);
});
