// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const lines = readFileSync(join(process.cwd(), ".env.example"), "utf8").split("\n");

it("documents API_FAILURE_SOURCES as an empty, server-only setting so ingestion is off by default", () => {
  const index = lines.findIndex((line) => line.startsWith("API_FAILURE_SOURCES="));
  expect(index).toBeGreaterThan(0);
  expect(lines[index]).toBe("API_FAILURE_SOURCES=");
  const comments = lines.slice(0, index).reverse();
  const block = comments.slice(0, comments.findIndex((line) => !line.startsWith("#"))).join("\n");
  expect(block).toContain("docs/api-error-reporting.md");
  expect(lines.some((line) => line.startsWith("NEXT_PUBLIC_API_FAILURE"))).toBe(false);
});
