// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ identity: vi.fn(), verify: vi.fn(), connectDb: vi.fn(), exists: vi.fn(), get: vi.fn(), operation: vi.fn(), download: vi.fn() }));
vi.mock("@/server/assistant/identity", () => ({ assistantIdentity: h.identity, verifyAssistantIdentity: h.verify }));
vi.mock("@/server/db", () => ({ connectDb: h.connectDb }));
vi.mock("@/server/assistant/models", () => ({ AssistantConversation: { exists: h.exists } }));
vi.mock("@/server/assistant/command-repository", () => ({ commandRepository: { get: h.get } }));
vi.mock("@/server/assistant/operations", () => ({ findAdminOperation: h.operation }));
vi.mock("@/server/assistant/report-download", () => ({ buildReportDownload: h.download }));
vi.mock("@/server/auth", () => ({ UserError: class UserError extends Error {} }));
import { GET } from "./route";
import { AssistantError } from "@/server/assistant/policy";
import type { StoredCommand } from "@/server/assistant/commands";

const conversationId = "111111111111111111111111", projectId = "222222222222222222222222", userId = "333333333333333333333333", commandId = "97b93c5d-6d9e-471c-b38c-034c4e46dc11";
const identity = { userId, sessionHash: "owned-session" };
const admin = { id: userId, name: "Admin", username: "admin", isAdmin: true, isQa: false, roles: ["admin"], capacityHoursPerDay: 8 };
let command: StoredCommand;
const request = (extra = "") => new Request(`https://team.invalid/api/admin-assistant/report?conversationId=${conversationId}&commandId=${commandId}${extra}`);
beforeEach(() => {
  vi.resetAllMocks();
  command = { id: commandId, operation: "exportProjectItemsCsv", title: "Download project items CSV", revision: 1, status: "awaiting_browser", browser: "csv", fields: { projectId }, missing: [], display: [], secretFields: [], secureInputs: [], expiresAt: new Date(Date.now() + 60000).toISOString(), ownerId: userId, sessionHash: identity.sessionHash, conversationId, fingerprint: "snapshot", createdAt: new Date().toISOString(), retainedUntil: new Date(Date.now() + 60000).toISOString() };
  h.identity.mockResolvedValue(identity); h.verify.mockResolvedValue(admin); h.exists.mockResolvedValue({ _id: conversationId }); h.get.mockImplementation(async () => structuredClone(command));
  h.operation.mockReturnValue({ id: "exportProjectItemsCsv", mode: "browser", browser: "csv", schema: z.object({ projectId: z.string().regex(/^[a-f\d]{24}$/i) }).strict() });
  h.download.mockResolvedValue({ filename: "APP-items.csv", content: '"Item","Hours"\n"Ship","1.25"' });
});

describe("server-owned assistant CSV download endpoint", () => {
  it("clears the cookie on session expiry during download", async () => {
    h.identity.mockRejectedValue(new AssistantError("Session ended", 401));
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toContain("tt_session=");
  });
  it("downloads an attachment using only an owned confirmed command's stored fields", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv;charset=utf-8");
    expect(response.headers.get("content-disposition")).toContain('attachment; filename="APP-items.csv"');
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe('"Item","Hours"\n"Ship","1.25"');
    expect(h.get).toHaveBeenCalledExactlyOnceWith(identity, conversationId, commandId);
    expect(h.download).toHaveBeenCalledExactlyOnceWith(admin, "exportProjectItemsCsv", { projectId });
    expect(h.exists).toHaveBeenCalledWith({ _id: conversationId, ownerId: userId, sessionHash: "owned-session", expiresAt: { $gt: expect.any(Date) } });
    expect(h.verify).toHaveBeenCalledTimes(2);
    expect(command.status).toBe("awaiting_browser");
    expect(JSON.stringify(command)).not.toContain('"Item","Hours"');
  });

  it.each(["&projectId=999999999999999999999999", "&filename=chosen.csv", "&url=https://evil.invalid", "&fields=%7B%7D"])("rejects client-selected report payloads %s", async extra => {
    expect((await GET(request(extra))).status).toBe(400);
    expect(h.download).not.toHaveBeenCalled();
  });

  it("requires an active conversation owned by the same Admin and session", async () => {
    h.exists.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(404);
    expect(h.get).not.toHaveBeenCalled();
    expect(h.download).not.toHaveBeenCalled();
  });

  it.each(["ready", "needs_input", "running", "cancelled", "succeeded", "unknown"] as const)("rejects a command in %s state", async status => {
    command.status = status;
    expect((await GET(request())).status).toBe(409);
    expect(h.download).not.toHaveBeenCalled();
  });

  it("rejects missing, expired or differently owned commands", async () => {
    h.get.mockResolvedValueOnce(null);
    expect((await GET(request())).status).toBe(404);
    command.expiresAt = "2000-01-01T00:00:00Z";
    expect((await GET(request())).status).toBe(409);
    command.expiresAt = new Date(Date.now() + 60000).toISOString(); command.ownerId = "other-admin";
    expect((await GET(request())).status).toBe(404);
    command.ownerId = userId; command.sessionHash = "other-session";
    expect((await GET(request())).status).toBe(404);
    expect(h.download).not.toHaveBeenCalled();
  });

  it("accepts only an exact registered browser CSV operation with valid stored inputs", async () => {
    h.operation.mockReturnValueOnce(undefined);
    expect((await GET(request())).status).toBe(400);
    h.operation.mockReturnValueOnce({ id: command.operation, mode: "browser", browser: "export" });
    expect((await GET(request())).status).toBe(400);
    command.browser = "export";
    expect((await GET(request())).status).toBe(400);
    command.browser = "csv"; command.fields = { projectId, filename: "injected.csv" };
    expect((await GET(request())).status).toBe(400);
    expect(h.download).not.toHaveBeenCalled();
  });

  it("reauthorizes after report reads and never returns file contents to a revoked session", async () => {
    h.verify.mockResolvedValueOnce(admin).mockRejectedValueOnce(new AssistantError("Your Admin session has ended.", 401));
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain("Ship");
  });

  it("denies authentication failures before touching report storage", async () => {
    h.identity.mockRejectedValue(new AssistantError("Admin access required.", 403));
    expect((await GET(request())).status).toBe(403);
    expect(h.exists).not.toHaveBeenCalled(); expect(h.download).not.toHaveBeenCalled();
  });

  it("never exposes report service error details", async () => {
    h.download.mockRejectedValue(new Error("mongodb://private-password@example.invalid/private"));
    const response = await GET(request());
    expect(response.status).toBe(502);
    expect(await response.text()).not.toMatch(/password|mongodb|private/);
  });
});
