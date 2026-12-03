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
  it.each(["2026-02-30", "2026-13-01", "2026-11-31"])("rejects impossible calendar dates such as %s", date => {
    expect(projectSchema.safeParse({ ...base, startDate: date }).success).toBe(false);
    expect(projectSchema.safeParse({ ...base, startDate: "2026-01-01", deadline: date }).success).toBe(false);
    expect(dateChangeSchema.safeParse({ field: "deadline", to: date, reason: "Client request" }).success).toBe(false);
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
  it("BUG-23 caps titles at 200 characters", () => {
    expect(itemSchema.safeParse({ ...base, title: "x".repeat(200) }).success).toBe(true);
    expect(itemSchema.safeParse({ ...base, title: "x".repeat(201) }).success).toBe(false);
  });
  it("allows unassigned work and requires a positive estimate", () => {
    for (const assigneeId of ["", null, undefined]) expect(itemSchema.parse({ ...base, assigneeId }).assigneeId).toBeNull();
    expect(itemSchema.safeParse({ ...base, assigneeId: "bad-id" }).success).toBe(false);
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
  it("accepts exactly one contact and trims the external name", () => {
    const external = { description: "API", externalProviderName: "  Priya (DevOps)  " };
    expect(dependencySchema.parse(external).externalProviderName).toBe("Priya (DevOps)");
    expect(dependencySchema.safeParse({ ...external, providerId: "64b7f0c2a1b2c3d4e5f60718" }).success).toBe(false);
    expect(dependencySchema.safeParse({ ...external, externalProviderName: " " }).success).toBe(false);
  });
  it("needs a person and a description", () => {
    expect(dependencySchema.safeParse({ providerId: "", description: "API", keepWorking: false }).success).toBe(false);
    expect(dependencySchema.safeParse({ providerId: "64b7f0c2a1b2c3d4e5f60718", description: "", keepWorking: false }).success).toBe(false);
    expect(dependencySchema.safeParse({ providerId: "64b7f0c2a1b2c3d4e5f60718", description: "API spec", neededBy: "", keepWorking: false }).success).toBe(true);
  });
});

describe("settingsSchema messages (BUG-18)", () => {
  it("names the field and range instead of raw validator text", async () => {
    const { settingsSchema } = await import("./validation");
    const r = settingsSchema.safeParse({ autoPauseHours: 10, deadlineBufferDays: 1, overEstimateRemainderPct: 25, withinEstimateTolerancePct: 500, defaultHoursPerDay: 8, defaultWorkDays: [1] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("Tolerance must be 0–100%");
  });
});
