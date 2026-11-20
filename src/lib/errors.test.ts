import { describe, it, expect } from "vitest";
import { isDbUnreachable, DB_UNREACHABLE_MESSAGE } from "./errors";

describe("isDbUnreachable", () => {
  it("detects Atlas DNS / server-selection failures", () => {
    expect(isDbUnreachable(Object.assign(new Error("querySrv ENOTFOUND _mongodb._tcp.x"), { code: "ENOTFOUND" }))).toBe(true);
    const sel = new Error("Server selection timed out");
    sel.name = "MongooseServerSelectionError";
    expect(isDbUnreachable(sel)).toBe(true);
  });
  it("ignores other errors", () => {
    expect(isDbUnreachable(new Error("boom"))).toBe(false);
    expect(isDbUnreachable("x")).toBe(false);
  });
  it("tells the admin what to check", () => {
    expect(DB_UNREACHABLE_MESSAGE).toMatch(/database/i);
  });
});
