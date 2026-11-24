import { describe, it, expect } from "vitest";
import { parseBranch } from "./branch";

describe("parseBranch", () => {
  it("accepts ordinary branch names", () => {
    expect(parseBranch("feature/login-page")).toEqual({ ok: true, value: "feature/login-page" });
    expect(parseBranch("  fix/TT-42_null-check  ")).toEqual({ ok: true, value: "fix/TT-42_null-check" });
    expect(parseBranch("main")).toEqual({ ok: true, value: "main" });
  });

  it("takes the branch out of a GitHub or GitLab branch link", () => {
    expect(parseBranch("https://github.com/acme/web/tree/feature/login")).toEqual({ ok: true, value: "feature/login" });
    expect(parseBranch("https://gitlab.com/acme/web/-/tree/fix/bug-7")).toEqual({ ok: true, value: "fix/bug-7" });
  });

  it("requires a name", () => {
    expect(parseBranch("").ok).toBe(false);
    expect(parseBranch("   ").ok).toBe(false);
  });

  it("rejects names git would not allow", () => {
    for (const bad of ["my branch", "a..b", "-start", "end/", "x.lock", "a~b", "a^b", "a:b", "a?b", "a*b", "a[b", "a\\b", "@", "a@{b", "/lead", "a//b", ".hidden", "a/.b", "end."]) {
      expect(parseBranch(bad).ok, bad).toBe(false);
    }
  });

  it("rejects commit links and other URLs", () => {
    expect(parseBranch("https://github.com/acme/web/commit/a1b2c3d").ok).toBe(false);
    expect(parseBranch("https://example.com/x").ok).toBe(false);
  });

  it("rejects very long names", () => {
    expect(parseBranch("a".repeat(201)).ok).toBe(false);
  });
});
