import { describe, it, expect } from "vitest";
import { requestFields, itemSchema, changeRequestSchema } from "./validation";

const past = new Date(Date.now() - 3_600_000).toISOString();
const future = new Date(Date.now() + 2 * 86_400_000).toISOString();
const id = "64b7f0c2a1b2c3d4e5f60718";

describe("requestFields", () => {
  it("accepts a past request from a stakeholder", () => {
    expect(requestFields.parse({ origin: "late_stakeholder", requestedBy: "  Rahul ", requestedAt: past }).requestedBy).toBe("Rahul");
  });
  it("rejects a future requested-on date", () => {
    const r = requestFields.safeParse({ origin: "original", requestedBy: "Lead", requestedAt: future });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe("Requested on can't be in the future");
  });
  it("needs a name", () => {
    expect(requestFields.safeParse({ origin: "original", requestedBy: "  ", requestedAt: past }).success).toBe(false);
  });
});

describe("item and change-request schemas", () => {
  const item = { title: "Login", priority: "high", estimateHours: 4, qaRequired: true, assigneeId: id };
  it("keeps request fields optional on items (server fills defaults)", () => {
    expect(itemSchema.safeParse(item).success).toBe(true);
    expect(itemSchema.parse({ ...item, origin: "late_missed", requestedBy: "Lead", requestedAt: past }).origin).toBe("late_missed");
  });
  it("requires who and when on a change request", () => {
    const base = { title: "Payments", reason: "Client call", changes: [{ kind: "remove", itemId: id }] };
    expect(changeRequestSchema.safeParse(base).success).toBe(false);
    expect(changeRequestSchema.safeParse({ ...base, origin: "late_stakeholder", requestedBy: "Rahul", requestedAt: past }).success).toBe(true);
  });
});

describe("change requests add tasks only", () => {
  it("drops any parent so added work is always a top-level task", () => {
    const r = changeRequestSchema.parse({
      title: "Payments", reason: "Client call", origin: "late_stakeholder", requestedBy: "Rahul", requestedAt: past,
      changes: [{ kind: "add", tempId: "a", title: "Stripe", assigneeId: id, estimateHours: 6, priority: "high", parentId: id }],
    });
    expect(r.changes[0]).not.toHaveProperty("parentId");
  });
});
