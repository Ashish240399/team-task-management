// @vitest-environment node
import { expect, it, vi } from "vitest";
import { z } from "zod";
vi.mock("server-only", () => ({}));
import { defineOperation } from "./operation-definition";

it("validates shared inputs before calling the existing action", async () => {
  const execute = vi.fn(async (input: { title: string }) => ({ ok: true as const, data: input.title }));
  const operation = defineOperation({ id: "test", title: "Test", schema: z.object({ title: z.string().trim().min(1) }).strict(), execute });
  await expect(operation.execute!({ title: " " })).rejects.toThrow();
  expect(execute).not.toHaveBeenCalled();
  expect(await operation.execute!({ title: " Project " })).toEqual({ ok: true, data: "Project" });
});
