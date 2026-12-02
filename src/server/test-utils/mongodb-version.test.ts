// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { TEST_MONGODB_VERSION } from "./mongodb-version";

it("is the single MongoDB version used by unit and end-to-end tests", () => {
  expect(TEST_MONGODB_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  const e2e = readFileSync(join(process.cwd(), "tests/e2e/task-import.ts"), "utf8");
  expect(e2e).toContain("TEST_MONGODB_VERSION");
  expect(e2e).not.toMatch(/version:\s*["']\d+\.\d+\.\d+["']/);
});
