import { describe, it, expect } from "vitest";
import { shouldBootstrapAdmin } from "./seed";

describe("shouldBootstrapAdmin", () => {
  const env = { SEED_ADMIN_USERNAME: "Admin", SEED_ADMIN_PASSWORD: "long-enough-pass" };
  it("bootstraps only when no admin exists and the seed username is used", () => {
    expect(shouldBootstrapAdmin({ adminExists: false, username: "admin", env })).toBe(true);
    expect(shouldBootstrapAdmin({ adminExists: true, username: "admin", env })).toBe(false);
    expect(shouldBootstrapAdmin({ adminExists: false, username: "someone", env })).toBe(false);
  });
  it("needs a seed password of at least 8 characters", () => {
    expect(shouldBootstrapAdmin({ adminExists: false, username: "admin", env: { SEED_ADMIN_USERNAME: "admin", SEED_ADMIN_PASSWORD: "short" } })).toBe(false);
    expect(shouldBootstrapAdmin({ adminExists: false, username: "admin", env: {} })).toBe(false);
  });
});
