import { describe, it, expect } from "vitest";
import { dependencyTransition } from "./dependencies";

const dep = { requesterId: "r", providerId: "p" };

describe("dependencyTransition (DEP-3)", () => {
  it("provider acknowledges then delivers; requester resolves", () => {
    expect(dependencyTransition({ ...dep, status: "open" }, "acknowledge", "p")).toEqual({ ok: true, status: "acknowledged" });
    expect(dependencyTransition({ ...dep, status: "acknowledged" }, "deliver", "p")).toEqual({ ok: true, status: "delivered" });
    expect(dependencyTransition({ ...dep, status: "open" }, "deliver", "p")).toEqual({ ok: true, status: "delivered" });
    expect(dependencyTransition({ ...dep, status: "delivered" }, "resolve", "r")).toEqual({ ok: true, status: "resolved" });
  });
  it("requester can reject a delivery back to acknowledged", () => {
    expect(dependencyTransition({ ...dep, status: "delivered" }, "reject", "r")).toEqual({ ok: true, status: "acknowledged" });
  });
  it("only the right person can act", () => {
    expect(dependencyTransition({ ...dep, status: "open" }, "acknowledge", "r")).toMatchObject({ ok: false });
    expect(dependencyTransition({ ...dep, status: "delivered" }, "resolve", "p")).toMatchObject({ ok: false });
  });
  it("admin can act for anyone", () => {
    expect(dependencyTransition({ ...dep, status: "open" }, "acknowledge", "admin", true)).toEqual({ ok: true, status: "acknowledged" });
  });
  it("rejects moves from the wrong state", () => {
    expect(dependencyTransition({ ...dep, status: "resolved" }, "deliver", "p")).toMatchObject({ ok: false });
    expect(dependencyTransition({ ...dep, status: "open" }, "resolve", "r")).toMatchObject({ ok: false });
  });
});

describe("withdraw (BUG-57)", () => {
  const dep = (status: "open" | "acknowledged" | "delivered" | "resolved") => ({ status, requesterId: "r", providerId: "p" });
  it("lets the requester withdraw an open or acknowledged request", () => {
    expect(dependencyTransition(dep("open"), "withdraw", "r")).toEqual({ ok: true, status: "resolved" });
    expect(dependencyTransition(dep("acknowledged"), "withdraw", "r")).toEqual({ ok: true, status: "resolved" });
  });
  it("doesn't let the provider withdraw, or withdraw after delivery", () => {
    expect(dependencyTransition(dep("open"), "withdraw", "p").ok).toBe(false);
    expect(dependencyTransition(dep("delivered"), "withdraw", "r").ok).toBe(false);
  });
});

it("lets the requester record an external contact's delivery", () => {
  const dep = { status: "open" as const, providerId: null, requesterId: "requester" };
  expect(dependencyTransition(dep, "deliver", "requester")).toEqual({ ok: true, status: "delivered" });
  expect(dependencyTransition(dep, "deliver", "bystander").ok).toBe(false);
});
