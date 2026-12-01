// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
vi.mock("server-only", () => ({}));
import { capabilities, handoffFor } from "./capabilities";

describe("Admin operation coverage", () => {
  it("explicitly registers every authenticated action boundary", () => {
    // Confirming physical presence must remain a deliberate human action.
    const excluded = new Set(["loginAction", "getItemDetailAction", "getRunningTimerAction", "unreadCountAction", "sprintChoicesAction", "confirmTimerAction"]);
    const registered = new Set(capabilities.map(c => c.id));
    for (const file of readdirSync("src/app/actions").filter(f => f.endsWith(".ts"))) {
      for (const match of readFileSync(`src/app/actions/${file}`, "utf8").matchAll(/export async function (\w+)/g)) {
        if (!excluded.has(match[1])) expect(registered.has(match[1]), `${file}: ${match[1]} has no assistant coverage`).toBe(true);
      }
    }
    expect(registered.has("exportData")).toBe(true);
  });
  it("requires resolved project and item targets instead of inventing them", () => {
    expect(() => handoffFor("saveSprintAction")).toThrow(/project/i);
    expect(() => handoffFor("createIssueAction", "../../api/export")).toThrow();
    expect(handoffFor("saveSprintAction", "123456789012345678901234")).toMatchObject({ href: "/projects/123456789012345678901234", operation: "saveSprintAction" });
  });
  it("hands sensitive operations to existing controls and never starts an export", () => {
    expect(handoffFor("revealPasswordAction")).toMatchObject({ href: "/users" });
    expect(handoffFor("exportData")).toMatchObject({ href: "/settings" });
    expect(() => handoffFor("dropDatabase")).toThrow(/supported/i);
  });
  it("targets time operations at an item's Time controls, not a read-only report", () => {
    for (const operation of ["addManualEntryAction", "requestCorrectionAction", "adminEditLogAction"]) {
      expect(() => handoffFor(operation)).toThrow(/item/i);
      expect(handoffFor(operation, "123456789012345678901234")).toMatchObject({ href: "/items/123456789012345678901234?tab=time" });
    }
  });
  it("targets work schedules and personal leave at the selected teammate's profile", () => {
    expect(() => handoffFor("setWorkDaysAction")).toThrow(/user/i);
    for (const operation of ["setWorkDaysAction", "addLeaveAction", "deleteLeaveAction"]) expect(handoffFor(operation, "123456789012345678901234").href).toBe("/users/123456789012345678901234");
    expect(handoffFor("addLeaveAction").href).toBe("/settings");
  });
});
