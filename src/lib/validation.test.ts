import { describe, it, expect } from "vitest";
import { userSchema, projectSchema, itemSchema, dateChangeSchema, dependencySchema } from "./validation";

describe("userSchema (AUTH-2)", () => {
  it("accepts a valid user and normalizes the username", () => {
    const r = userSchema.parse({ name: "Ravi K", username: " Ravi.K ", roles: ["member"], password: "abcdefgh" });
    expect(r.username).toBe("ravi.k");
  });
  it("needs at least one role and an 8+ char password", () => {
    expect(userSchema.safeParse({ name: "R", username: "ravi", roles: [], password: "abcdefgh" }).success).toBe(false);
    expect(userSchema.safeParse({ name: "R", username: "ravi", roles: ["qa"], password: "short" }).success).toBe(false);
  });
  it("rejects usernames with spaces", () => {
    expect(userSchema.safeParse({ name: "R", username: "ra vi", roles: ["qa"], password: "abcdefgh" }).success).toBe(false);
  });
});

describe("projectSchema (PRJ-2)", () => {
  const base = { name: "Website", code: "web", priority: "medium", startDate: "2026-11-21", deadline: "2026-12-31" };
  it("requires start date and deadline", () => {
    expect(projectSchema.safeParse({ ...base, startDate: "" }).success).toBe(false);
    expect(projectSchema.safeParse({ ...base, deadline: "" }).success).toBe(false);
  });
  it("uppercases the code", () => {
    expect(projectSchema.parse(base).code).toBe("WEB");
  });
  it("rejects a deadline before the start date", () => {
    const r = projectSchema.safeParse({ ...base, deadline: "2026-11-01" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe("The deadline must be on or after the start date");
  });
});

describe("itemSchema (TSK-1)", () => {
  const base = { title: "Login page", priority: "high", estimateHours: 6, qaRequired: true, assigneeId: "64b7f0c2a1b2c3d4e5f60718" };
  it("accepts estimates in 0.25 h steps", () => {
    expect(itemSchema.parse({ ...base, estimateHours: 1.75 }).estimateHours).toBe(1.75);
    expect(itemSchema.safeParse({ ...base, estimateHours: 1.3 }).success).toBe(false);
  });
  it("requires an assignee and a positive estimate", () => {
    expect(itemSchema.safeParse({ ...base, assigneeId: "" }).success).toBe(false);
    expect(itemSchema.safeParse({ ...base, estimateHours: 0 }).success).toBe(false);
  });
});

describe("dateChangeSchema (PRJ-3)", () => {
  it("needs a reason", () => {
    expect(dateChangeSchema.safeParse({ field: "deadline", to: "2026-12-31", reason: " " }).success).toBe(false);
    expect(dateChangeSchema.safeParse({ field: "deadline", to: "2026-12-31", reason: "Client asked" }).success).toBe(true);
  });
});

describe("dependencySchema (DEP-1)", () => {
  it("needs a person and a description", () => {
    expect(dependencySchema.safeParse({ providerId: "", description: "API", keepWorking: false }).success).toBe(false);
    expect(dependencySchema.safeParse({ providerId: "64b7f0c2a1b2c3d4e5f60718", description: "", keepWorking: false }).success).toBe(false);
    expect(dependencySchema.safeParse({ providerId: "64b7f0c2a1b2c3d4e5f60718", description: "API spec", neededBy: "", keepWorking: false }).success).toBe(true);
  });
});
