import { describe, it, expect } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext (BUG-60)", () => {
  it("keeps same-site paths with their query", () => {
    expect(safeNext("/approvals")).toBe("/approvals");
    expect(safeNext("/projects/1?item=2")).toBe("/projects/1?item=2");
  });
  it("falls back to home for anything else", () => {
    for (const bad of [undefined, null, "", "https://evil.example", "//evil.example", String.raw`/\evil.example`, "approvals", "/login?next=/x"]) expect(safeNext(bad)).toBe("/");
  });
});
