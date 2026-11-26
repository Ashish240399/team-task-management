// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDb: vi.fn(), running: vi.fn(), getRunningLog: vi.fn(),
  persistProjections: vi.fn(), settings: vi.fn(), admins: vi.fn(),
  notify: vi.fn(), updateSettings: vi.fn(),
}));
vi.mock("@/server/db", () => ({ connectDb: mocks.connectDb }));
vi.mock("@/server/work", () => ({ getRunningLog: mocks.getRunningLog }));
vi.mock("@/server/jobs", () => ({ persistProjections: mocks.persistProjections }));
vi.mock("@/server/audit", () => ({ notify: mocks.notify }));
vi.mock("@/server/models", () => ({
  TimeLog: { find: () => ({ lean: mocks.running }) },
  Settings: { findOne: mocks.settings, updateOne: mocks.updateSettings },
  User: { find: () => ({ lean: mocks.admins }) },
}));
import { GET } from "./route";

describe("daily cron (mocked services; no production requests)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-21T18:30:00Z"));
    vi.stubEnv("CRON_SECRET", "qa-local-secret");
    mocks.running.mockResolvedValue([]);
    mocks.admins.mockResolvedValue([{ _id: "admin" }]);
    mocks.settings.mockResolvedValue({ lastBackupReminder: new Date() });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
  const request = () => new Request("https://qa.invalid/api/cron", { headers: { authorization: "Bearer qa-local-secret" } });

  it("rejects an unauthenticated request before accessing the DB", async () => {
    const result = await GET(new Request("https://qa.invalid/api/cron"));
    expect(result.status).toBe(401);
    expect(mocks.connectDb).not.toHaveBeenCalled();
    expect(mocks.persistProjections).not.toHaveBeenCalled();
  });
  it("checks each active task for the same user and counts expired timers", async () => {
    mocks.running.mockResolvedValue([{ userId: "dev", workItemId: "fresh" }, { userId: "dev", workItemId: "expired" }]);
    mocks.getRunningLog.mockImplementation(async (_userId, workItemId) => workItemId === "expired" ? null : { id: "still-running" });
    expect(await (await GET(request())).json()).toEqual({ checked: 2, autoPaused: 1, projections: "refreshed" });
    expect(mocks.persistProjections).toHaveBeenCalledOnce();
  });
  it("sends the first backup reminder and records its timestamp", async () => {
    mocks.settings.mockResolvedValue(null);
    await GET(request());
    expect(mocks.notify).toHaveBeenCalledWith(["admin"], expect.objectContaining({ type: "backup", href: "/settings" }));
    expect(mocks.updateSettings).toHaveBeenCalledWith({ key: "global" }, { lastBackupReminder: new Date() }, { upsert: true });
  });
  it("does not repeat a backup reminder sent in the last 6.5 days", async () => {
    mocks.settings.mockResolvedValue({ lastBackupReminder: new Date(Date.now() - 6 * 86400000) });
    await GET(request());
    expect(mocks.notify).not.toHaveBeenCalled();
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });
  it("sends a new weekly reminder after seven days", async () => {
    mocks.settings.mockResolvedValue({ lastBackupReminder: new Date(Date.now() - 7 * 86400000) });
    await GET(request());
    expect(mocks.notify).toHaveBeenCalledOnce();
    expect(mocks.updateSettings).toHaveBeenCalledOnce();
  });
});
