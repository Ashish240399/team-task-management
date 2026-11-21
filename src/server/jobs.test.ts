// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ connectDb: vi.fn(), getProjection: vi.fn(), project: vi.fn(), admins: vi.fn(), bulkWrite: vi.fn(), notify: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: mocks.connectDb }));
vi.mock("./planning", () => ({ getProjection: mocks.getProjection }));
vi.mock("./audit", () => ({ notify: mocks.notify }));
vi.mock("./models", () => ({ Project: { findById: mocks.project }, User: { find: () => ({ lean: mocks.admins }) }, WorkItem: { bulkWrite: mocks.bulkWrite } }));
import { persistProjections } from "./jobs";

describe("deadline and risk alerts (mocked persistence, not live delivery)", () => {
  let doc: { name: string; status: string; health: string; memberIds: string[]; deadlineNotified: boolean; projectedFinish?: string | null; save: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    vi.resetAllMocks();
    doc = { name: "QA-TEST Project", status: "active", health: "on_track", memberIds: ["member"], deadlineNotified: false, save: vi.fn() };
    mocks.project.mockResolvedValue(doc);
    mocks.admins.mockResolvedValue([{ _id: "admin" }]);
    mocks.getProjection.mockResolvedValue({ items: {}, projects: { p: { finish: "2026-11-24", health: "on_track" } }, input: { today: "2026-11-21", projects: [{ id: "p", deadline: "2026-11-24" }] } });
  });
  it.each([0, 1, 2, 3])("sends the deadline alert with %i day(s) left and marks it notified", async (days) => {
    const input = await mocks.getProjection();
    input.input.projects[0].deadline = `2026-11-${21 + days}`;
    await persistProjections();
    expect(mocks.notify).toHaveBeenCalledWith(["admin", "member"], expect.objectContaining({ type: "deadline_soon", text: expect.stringContaining(`deadline in ${days} day`) }));
    expect(doc.deadlineNotified).toBe(true);
    expect(doc.save).toHaveBeenCalledOnce();
  });
  it.each(["2026-11-20", "2026-11-25"])("does not send a deadline alert for %s", async (deadline) => {
    const input = await mocks.getProjection();
    input.input.projects[0].deadline = deadline;
    await persistProjections();
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it("does not duplicate an already-sent deadline alert", async () => {
    doc.deadlineNotified = true;
    await persistProjections();
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it("notifies active-project members and admins when health worsens", async () => {
    const input = await mocks.getProjection();
    input.projects.p.health = "will_miss";
    doc.deadlineNotified = true;
    await persistProjections();
    expect(mocks.notify).toHaveBeenCalledWith(["admin", "member"], expect.objectContaining({ type: "project_risk" }));
    expect(doc.health).toBe("will_miss");
    expect(doc.projectedFinish).toBe("2026-11-24");
  });
  it("does not send active-project alerts for an on-hold project", async () => {
    doc.status = "on_hold";
    const input = await mocks.getProjection();
    input.projects.p.health = "will_miss";
    await persistProjections();
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
