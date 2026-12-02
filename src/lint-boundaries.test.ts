// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const eslint = new ESLint({ cwd: process.cwd() });
const restricted = async (code: string, filePath: string) =>
  (await eslint.lintText(code, { filePath }))[0].messages.filter((m) => m.ruleId === "no-restricted-imports");

describe("test-only helpers stay out of application code", () => {
  it("rejects importing src/server/test-utils from application files", async () => {
    expect(await restricted('import { startTestReplSet } from "@/server/test-utils/replset";\nvoid startTestReplSet;\n', "src/server/api-failures/store.ts")).toHaveLength(1);
    expect(await restricted('import { startTestReplSet } from "../test-utils/replset";\nvoid startTestReplSet;\n', "src/server/api-failures/http.ts")).toHaveLength(1);
    expect(await restricted('import { TEST_MONGODB_VERSION } from "@/server/test-utils/mongodb-version";\nvoid TEST_MONGODB_VERSION;\n', "src/app/page.tsx")).toHaveLength(1);
  }, 60_000);
  it("allows tests and the helpers themselves to import them", async () => {
    expect(await restricted('import { startTestReplSet } from "@/server/test-utils/replset";\nvoid startTestReplSet;\n', "src/server/api-failures/store.test.ts")).toEqual([]);
    expect(await restricted('import { TEST_MONGODB_VERSION } from "./mongodb-version";\nvoid TEST_MONGODB_VERSION;\n', "src/server/test-utils/replset.ts")).toEqual([]);
  }, 60_000);
});
