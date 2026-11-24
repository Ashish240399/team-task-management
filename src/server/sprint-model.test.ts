// @vitest-environment node
import { expect, it } from "vitest";
import { Sprint } from "./models";

it("declares project-scoped sprint name uniqueness with case-insensitive collation", () => {
  const nameIndex = Sprint.schema.indexes().find(([keys]) => keys.projectId === 1 && keys.name === 1);
  expect(nameIndex).toEqual([{ projectId: 1, name: 1 }, expect.objectContaining({ unique: true, collation: { locale: "en", strength: 2 } })]);
});
