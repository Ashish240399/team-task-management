import { describe, it, expect } from "vitest";
import { manualEntrySchema, correctionSchema, leaveSchema, settingsSchema, changeRequestSchema } from "./validation";

const id = "64b7f0c2a1b2c3d4e5f60718";

describe("manualEntrySchema (TMR-9)", () => {
  it("needs item, date, start, end and a reason", () => {
    expect(manualEntrySchema.safeParse({ itemId: id, date: "2026-11-20", start: "09:00", end: "11:30", reason: "Forgot the timer" }).success).toBe(true);
    expect(manualEntrySchema.safeParse({ itemId: id, date: "2026-11-20", start: "9", end: "11:30", reason: "x" }).success).toBe(false);
    expect(manualEntrySchema.safeParse({ itemId: id, date: "2026-11-20", start: "09:00", end: "11:30", reason: "" }).success).toBe(false);
  });
});

describe("correctionSchema (TMR-8)", () => {
  it("needs a reason", () => {
    expect(correctionSchema.safeParse({ date: "2026-11-20", start: "09:00", end: "10:00", reason: " " }).success).toBe(false);
  });
});

describe("leaveSchema (USR-4)", () => {
  it("accepts a user leave or a holiday and checks the order", () => {
    expect(leaveSchema.safeParse({ userId: id, from: "2026-12-01", to: "2026-12-03", note: "" }).success).toBe(true);
    expect(leaveSchema.safeParse({ userId: null, from: "2026-12-25", to: "2026-12-25", note: "Christmas" }).success).toBe(true);
    expect(leaveSchema.safeParse({ userId: null, from: "2026-12-25", to: "2026-12-24", note: "" }).success).toBe(false);
  });
});

describe("settingsSchema (§5.16)", () => {
  it("keeps values in sensible ranges", () => {
    const ok = { autoPauseHours: 10, deadlineBufferDays: 1, overEstimateRemainderPct: 25, withinEstimateTolerancePct: 10, defaultHoursPerDay: 8, defaultWorkDays: [1, 2, 3, 4, 5] };
    expect(settingsSchema.safeParse(ok).success).toBe(true);
    expect(settingsSchema.safeParse({ ...ok, autoPauseHours: 0 }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...ok, defaultWorkDays: [] }).success).toBe(false);
  });
});

describe("changeRequestSchema (CHG-1)", () => {
  it("needs a title, reason and at least one valid change", () => {
    const base = { title: "Add payments", reason: "Client request", origin: "late_stakeholder", requestedBy: "Rahul", requestedAt: new Date(Date.now() - 60_000).toISOString() };
    expect(changeRequestSchema.safeParse({ ...base, changes: [] }).success).toBe(false);
    expect(changeRequestSchema.safeParse({ ...base, changes: [{ kind: "remove", itemId: id }] }).success).toBe(true);
    expect(changeRequestSchema.safeParse({ ...base, changes: [{ kind: "reestimate", itemId: id, estimateHours: 1.1 }] }).success).toBe(false);
    expect(changeRequestSchema.safeParse({ ...base, changes: [{ kind: "add", tempId: "a", title: "Stripe", assigneeId: id, estimateHours: 6, priority: "high" }] }).success).toBe(true);
  });
});
