import { describe, it, expect } from "vitest";
import { auditChanges, entityLabel } from "./audit-view";

describe("audit view (BUG-17)", () => {
  it("uses plain words for entities", () => {
    expect(entityLabel("workItem")).toBe("Task");
    expect(entityLabel("changeRequest")).toBe("Change request");
    expect(entityLabel("somethingNew")).toBe("Something New");
  });
  it("lists only the fields that changed", () => {
    expect(auditChanges({ name: "A", status: "planning", memberIds: ["1"] }, { name: "A", status: "active", memberIds: ["1", "2"] })).toEqual([
      { field: "status", before: "planning", after: "active" },
      { field: "member ids", before: "1", after: "1, 2" },
    ]);
  });
  it("shows new values when there was no before", () => {
    expect(auditChanges(null, { reason: "late", estimateHours: 2 })).toEqual([
      { field: "reason", before: "—", after: "late" },
      { field: "estimate hours", before: "—", after: "2" },
    ]);
  });
});
