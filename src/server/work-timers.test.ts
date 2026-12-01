// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";

const db = vi.hoisted(() => ({
  items: new Map<string, Record<string, unknown>>(),
  logs: [] as Log[],
  actor: null as CurrentUser | null,
  project: null as Record<string, unknown> | null,
}));

type Log = {
  _id: Types.ObjectId;
  userId: string | Types.ObjectId;
  workItemId: Types.ObjectId;
  projectId: Types.ObjectId;
  kind: string;
  source: string;
  approvalStatus: string;
  submissionNumber: number;
  startedAt: Date;
  endedAt: Date | null;
  durationMin: number;
  workDate: string;
  confirmedAt?: Date | null;
  confirmationRequestedAt?: Date | null;
  save: () => Promise<void>;
  toObject: () => Record<string, unknown>;
};

function query<T>(result: T) {
  return Object.assign(Promise.resolve(result), { lean: async () => result, sort: () => query(result) });
}

function findLogs(filter: Record<string, unknown>) {
  return db.logs.filter(log => Object.entries(filter).every(([key, value]) => {
    const field = log[key as keyof Log];
    if (value && typeof value === "object" && "$ne" in value) return field !== value.$ne;
    return value === null ? field == null : String(field) === String(value);
  }));
}

function addLog(data: Partial<Log> & Pick<Log, "workItemId" | "projectId" | "userId">) {
  const log: Log = {
    _id: new Types.ObjectId(),
    kind: "dev", source: "timer", approvalStatus: "approved", submissionNumber: 1,
    durationMin: 0, workDate: "2026-11-24", startedAt: new Date(), endedAt: null,
    ...data,
    save: async () => {},
    toObject: () => ({ ...log }),
  };
  db.logs.push(log);
  return log;
}

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./auth", () => ({ actor: async () => db.actor, UserError: class extends Error {} }));
vi.mock("./action", () => ({
  run: async (operation: () => Promise<unknown>) => {
    try { return { ok: true, data: await operation() }; }
    catch (error) { return { ok: false, error: (error as Error).message }; }
  },
}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./queries", () => ({ itemDetail: vi.fn(), runningTimer: vi.fn() }));
vi.mock("./planning-transaction", () => ({ withItemPlanning: async (_: string, operation: () => Promise<unknown>) => operation() }));
vi.mock("./audit", () => ({ activity: vi.fn(), audit: vi.fn(), notify: vi.fn() }));
vi.mock("./models", () => ({
  Project: { findById: () => query(db.project) },
  Sprint: { findById: () => query({ projectId: db.project?._id, startDate: "2026-11-02", workingDates: ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"], developmentDays: 3, qaDays: 1, deploymentDays: 1 }) },
  Settings: { findOne: () => query({ timezone: "UTC", autoPauseHours: 10 }) },
  WorkItem: { findById: (id: unknown) => query(db.items.get(String(id))), exists: async () => null },
  TimeLog: {
    findOneAndUpdate: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      const log = findLogs(filter)[0];
      if (!log) return null;
      Object.assign(log, update.$set);
      return log;
    },
    findOne: (filter: Record<string, unknown>) => query(findLogs(filter)[0] ?? null),
    find: (filter: Record<string, unknown>) => query(findLogs(filter)),
    exists: async (filter: Record<string, unknown>) => findLogs(filter).length > 0,
    create: async (data: Parameters<typeof addLog>[0]) => addLog(data),
  },
  Submission: { find: () => query([]), create: vi.fn(), updateOne: vi.fn() },
  Issue: { find: () => query([]) },
  Dependency: { create: async (data: unknown) => data },
  Leave: { find: () => query([]) },
  User: { find: () => query([]), findById: (id: string) => query({ ...[dev, admin, qa].find(user => user.id === id), isActive: true }) },
}));

import { confirmTimerAction, pauseTimerAction } from "@/app/actions/work";
import { assertActiveQaTimer, completeWork, confirmTimer, finishTesting, getRunningLogs, pauseTimer, raiseDependency, startQa, startTimer } from "./work";
import { notify } from "./audit";
import { Submission } from "./models";

const dev: CurrentUser = { id: String(new Types.ObjectId()), name: "Dev", username: "dev", roles: ["member"], isAdmin: false, isQa: false, capacityHoursPerDay: 8 };
const admin: CurrentUser = { ...dev, id: String(new Types.ObjectId()), name: "Admin", username: "admin", roles: ["admin"], isAdmin: true };
const qa: CurrentUser = { ...dev, id: String(new Types.ObjectId()), name: "QA", username: "qa", roles: ["qa"], isQa: true };
const projectId = new Types.ObjectId();
const sprintId = new Types.ObjectId();
const now = new Date("2026-11-24T17:00:00Z");

function task(title: string, status = "todo", submissionCount = 0, assigneeId: Types.ObjectId | null = new Types.ObjectId(dev.id)) {
  const _id = new Types.ObjectId();
  const item = {
    _id, id: String(_id), title, projectId, sprintId, status, submissionCount, qaCycles: 0,
    assigneeId, qaUserId: new Types.ObjectId(qa.id),
    branch: "feature/timers", plannedStartDate: "2026-11-02", plannedFinishDate: "2026-11-02",
    estimateHours: assigneeId ? 0 : 1, save: async () => {},
  };
  db.items.set(item.id, item);
  return item;
}

const activeIds = () => db.logs.filter(log => log.endedAt === null).map(log => String(log.workItemId));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("APP_TIMEZONE", "UTC");
  db.items.clear();
  db.logs.length = 0;
  db.actor = dev;
  db.project = { _id: projectId, status: "active", startDate: new Date("2026-11-01"), memberIds: [new Types.ObjectId(dev.id), new Types.ObjectId(qa.id), new Types.ObjectId(admin.id)] };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("evening timer maintenance", () => {
  function eveningTask(kind = "dev") {
    vi.stubEnv("APP_TIMEZONE", "Asia/Kolkata");
    vi.setSystemTime(new Date("2026-11-24T16:30:00Z"));
    const item = task("Late task", kind === "qa" ? "in_qa" : "in_progress");
    const log = addLog({ userId: dev.id, workItemId: item._id, projectId, kind, startedAt: new Date("2026-11-24T14:30:00Z") });
    return { item, log };
  }

  it("sends one notification per unattended task without a page visit being treated as confirmation", async () => {
    const { item, log } = eveningTask();
    await getRunningLogs(dev.id);
    await getRunningLogs(dev.id);
    expect(log.confirmationRequestedAt).toEqual(new Date("2026-11-24T16:30:00Z"));
    expect(notify).toHaveBeenCalledExactlyOnceWith([dev.id], expect.objectContaining({ type: "timer_confirmation", href: `/items/${item.id}` }));
    expect(log.endedAt).toBeNull();
  });

  it("retries the reminder if looking up the task fails after claiming it", async () => {
    const { log } = eveningTask();
    const { WorkItem } = await import("./models");
    const lookup = vi.spyOn(WorkItem, "findById").mockImplementationOnce(() => { throw new Error("temporary database outage"); });
    try {
      await expect(getRunningLogs(dev.id)).rejects.toThrow("temporary database outage");
      expect(log.confirmationRequestedAt).toBeNull();
      await getRunningLogs(dev.id);
      expect(notify).toHaveBeenCalledExactlyOnceWith([dev.id], expect.objectContaining({ type: "timer_confirmation" }));
    } finally { lookup.mockRestore(); }
  });

  it.each(["dev", "rework", "qa"])("stops unanswered %s time at 10 PM and marks it for review", async kind => {
    const { item, log } = eveningTask(kind);
    await getRunningLogs(dev.id);
    vi.setSystemTime(new Date("2026-11-24T17:30:00Z"));
    expect(await getRunningLogs(dev.id)).toEqual([]);
    expect(log).toMatchObject({ endedAt: new Date("2026-11-24T16:30:00Z"), durationMin: 120, autoPaused: true, needsReview: true });
    expect(item.status).toBe(kind === "qa" ? "in_qa" : "paused");
    await getRunningLogs(dev.id);
    expect(db.logs).toHaveLength(1);
  });

  it("keeps confirmed work running with the response window included", async () => {
    const { item, log } = eveningTask();
    await getRunningLogs(dev.id);
    vi.setSystemTime(new Date("2026-11-24T17:00:00Z"));
    await expect(confirmTimerAction(item.id)).resolves.toMatchObject({ ok: true });
    vi.setSystemTime(new Date("2026-11-24T18:00:00Z"));
    expect(await getRunningLogs(dev.id)).toEqual([log]);
    await pauseTimer(dev, "End of day", item.id);
    expect(log).toMatchObject({ durationMin: 210, autoPaused: false, confirmationRequestedAt: null });
  });

  it("rejects confirmation at the deadline and requires an explicit resume", async () => {
    const { item, log } = eveningTask();
    await getRunningLogs(dev.id);
    vi.setSystemTime(new Date("2026-11-24T17:30:00Z"));
    await expect(confirmTimer(dev, item.id)).rejects.toThrow(/resume/i);
    expect(log.durationMin).toBe(120);
    await startTimer(dev, item.id);
    expect(activeIds()).toEqual([item.id]);
    expect(db.logs[1].startedAt).toEqual(new Date("2026-11-24T17:30:00Z"));
    expect(log.durationMin).toBe(120);
  });

  it("rolls back to 10 PM immediately when the developer says they are not working", async () => {
    const { item, log } = eveningTask();
    await getRunningLogs(dev.id);
    vi.setSystemTime(new Date("2026-11-24T17:00:00Z"));
    await expect(confirmTimerAction(item.id, false)).resolves.toMatchObject({ ok: true });
    expect(log).toMatchObject({ endedAt: new Date("2026-11-24T16:30:00Z"), durationMin: 120, needsReview: true });
    expect(item.status).toBe("paused");
    expect(activeIds()).toEqual([]);
  });

  it("cannot confirm another developer's timer", async () => {
    const { item, log } = eveningTask();
    await getRunningLogs(dev.id);
    await expect(confirmTimer(qa, item.id)).rejects.toThrow();
    expect(log.confirmedAt).toBeFalsy();
    expect(log.confirmationRequestedAt).toEqual(new Date("2026-11-24T16:30:00Z"));
  });

  it("confirms only the selected task while the other timer expires", async () => {
    const { item, log } = eveningTask();
    const other = task("Other", "in_progress");
    const otherLog = addLog({ userId: dev.id, workItemId: other._id, projectId, startedAt: log.startedAt });
    await getRunningLogs(dev.id);
    vi.setSystemTime(new Date("2026-11-24T17:00:00Z"));
    await confirmTimer(dev, item.id);
    vi.setSystemTime(new Date("2026-11-24T17:30:00Z"));
    expect(await getRunningLogs(dev.id)).toEqual([log]);
    expect(otherLog.durationMin).toBe(120);
  });

  it("deduplicates concurrent reminder claims from detached database snapshots", async () => {
    const { log } = eveningTask();
    const { TimeLog } = await import("./models");
    const read = vi.spyOn(TimeLog, "find").mockImplementation(() => query([{ ...log }]) as never);
    try {
      const [first, second] = await Promise.all([getRunningLogs(dev.id), getRunningLogs(dev.id)]);
      expect(first[0].confirmationRequestedAt).toEqual(new Date("2026-11-24T16:30:00Z"));
      expect(second[0].confirmationRequestedAt).toEqual(new Date("2026-11-24T16:30:00Z"));
      expect(notify).toHaveBeenCalledExactlyOnceWith([dev.id], expect.objectContaining({ type: "timer_confirmation" }));
    } finally { read.mockRestore(); }
  });

  it("does not overwrite a timely confirmation when cleanup has an older snapshot", async () => {
    const { log } = eveningTask();
    await getRunningLogs(dev.id);
    const stale = { ...log };
    vi.setSystemTime(new Date("2026-11-24T17:00:00Z"));
    await confirmTimer(dev, String(log.workItemId));
    vi.setSystemTime(new Date("2026-11-24T17:30:00Z"));
    const { TimeLog } = await import("./models");
    const read = vi.spyOn(TimeLog, "find").mockImplementation(() => query([stale]) as never);
    try {
      expect(await getRunningLogs(dev.id)).toEqual([log]);
      expect(log).toMatchObject({ endedAt: null, confirmedAt: new Date("2026-11-24T17:00:00Z"), confirmationRequestedAt: null });
    } finally { read.mockRestore(); }
  });
});

describe("independent task timers", () => {
  it.each([false, true])("starts both tasks even with legacy switch confirmation set to %s", async confirmSwitch => {
    const first = task("First");
    const second = task("Second");
    await startTimer(dev, first.id);
    vi.setSystemTime(new Date("2026-11-24T17:05:00Z"));
    await expect(startTimer(dev, second.id, confirmSwitch)).resolves.toEqual({ needsConfirm: false });

    expect(activeIds()).toEqual([first.id, second.id]);
    expect([first.status, second.status]).toEqual(["in_progress", "in_progress"]);
    expect(db.logs.map(log => log.startedAt.toISOString())).toEqual(["2026-11-24T17:00:00.000Z", "2026-11-24T17:05:00.000Z"]);
  });

  it.each([dev, admin])("lets $name take several unassigned tasks and start their timers", async user => {
    const first = task("First", "todo", 0, null);
    const second = task("Second", "todo", 0, null);
    await startTimer(user, first.id);
    await startTimer(user, second.id);

    expect(activeIds()).toEqual([first.id, second.id]);
    expect([first.status, second.status]).toEqual(["in_progress", "in_progress"]);
    expect([first.assigneeId, second.assigneeId].map(String)).toEqual([user.id, user.id]);
  });

  it("rejects a duplicate timer for a task even when another task appears first", async () => {
    const first = task("First", "in_progress");
    const second = task("Second", "in_progress");
    addLog({ userId: dev.id, workItemId: first._id, projectId });
    addLog({ userId: dev.id, workItemId: second._id, projectId });
    await expect(startTimer(dev, second.id, true)).rejects.toThrow(/already running/);
    expect(activeIds()).toEqual([first.id, second.id]);
  });

  it("pauses the chosen task through the server action", async () => {
    const first = task("First", "in_progress");
    const second = task("Second", "in_progress");
    addLog({ userId: dev.id, workItemId: first._id, projectId, startedAt: new Date("2026-11-24T15:00:00Z") });
    const target = addLog({ userId: dev.id, workItemId: second._id, projectId, startedAt: new Date("2026-11-24T16:00:00Z") });

    await expect(pauseTimerAction("Meeting", second.id)).resolves.toMatchObject({ ok: true });
    expect(activeIds()).toEqual([first.id]);
    expect([first.status, second.status]).toEqual(["in_progress", "paused"]);
    expect(target.durationMin).toBe(60);
  });

  it("leaves a task in progress when another person is still timing work on it", async () => {
    const item = task("Shared", "in_progress");
    const mine = addLog({ userId: dev.id, workItemId: item._id, projectId });
    const other = addLog({ userId: new Types.ObjectId(), workItemId: item._id, projectId });

    await pauseTimer(dev, "Meeting", item.id);
    expect(mine.endedAt).toEqual(now);
    expect(other.endedAt).toBeNull();
    expect(item.status).toBe("in_progress");
  });

  it("requires a task when several timers are active", async () => {
    const first = task("First", "in_progress");
    const second = task("Second", "in_progress");
    addLog({ userId: dev.id, workItemId: first._id, projectId });
    addLog({ userId: dev.id, workItemId: second._id, projectId });
    await expect(pauseTimer(dev, "Meeting")).rejects.toThrow(/which task|select|choose/i);
    expect(activeIds()).toEqual([first.id, second.id]);
  });

  it("completes a task and closes its timer even when another timer appears first", async () => {
    const first = task("First", "in_progress");
    const second = task("Second", "in_progress");
    addLog({ userId: dev.id, workItemId: first._id, projectId });
    addLog({ userId: dev.id, workItemId: second._id, projectId });

    await completeWork(dev, second.id, { commits: [], qaReady: false });
    expect(activeIds()).toEqual([first.id]);
    expect([first.status, second.status]).toEqual(["in_progress", "done"]);
  });

  it("closes the completed task's development timers for all users", async () => {
    const first = task("First", "in_progress");
    const second = task("Shared", "in_progress");
    addLog({ userId: dev.id, workItemId: first._id, projectId });
    addLog({ userId: dev.id, workItemId: second._id, projectId });
    addLog({ userId: new Types.ObjectId(), workItemId: second._id, projectId });

    await completeWork(dev, second.id, { commits: [], qaReady: false });
    expect(activeIds()).toEqual([first.id]);
  });

  it("blocks a task for a dependency and closes only its timer", async () => {
    const first = task("First", "in_progress");
    const second = task("Second", "in_progress");
    addLog({ userId: dev.id, workItemId: first._id, projectId });
    addLog({ userId: dev.id, workItemId: second._id, projectId });

    await raiseDependency(dev, second.id, { providerId: qa.id, description: "Needs an API contract", keepWorking: false });
    expect(activeIds()).toEqual([first.id]);
    expect([first.status, second.status]).toEqual(["in_progress", "blocked"]);
  });

  it("rejects a read-only PM provider before blocking work or closing its timer", async () => {
    const item = task("Search", "in_progress");
    addLog({ userId: dev.id, workItemId: item._id, projectId });
    const pmId = new Types.ObjectId();
    db.project!.memberIds = [new Types.ObjectId(dev.id), pmId];
    const { User } = await import("./models");
    const provider = vi.spyOn(User, "findById").mockReturnValue(query({ name: "Product Manager", roles: ["product_manager"], isActive: true }) as never);
    try {
      await expect(raiseDependency(dev, item.id, { providerId: String(pmId), description: "Need access", keepWorking: false })).rejects.toThrow(/read.only/i);
      expect(item.status).toBe("in_progress");
      expect(activeIds()).toEqual([item.id]);
    } finally { provider.mockRestore(); }
  });

  it("allows concurrent QA rounds and finishes only the round on the selected task", async () => {
    const first = task("First", "ready_for_qa", 1);
    const second = task("Second", "ready_for_qa", 2);
    await startQa(qa, first.id);
    await startQa(qa, second.id);
    expect(activeIds()).toEqual([first.id, second.id]);

    await expect(assertActiveQaTimer(qa, second)).resolves.toMatchObject({ workItemId: second._id, submissionNumber: 2 });
    await expect(finishTesting(qa, second.id)).resolves.toEqual({ clean: true });
    expect(activeIds()).toEqual([first.id]);
    expect([first.status, second.status]).toEqual(["in_qa", "ready_for_prod"]);
  });

  it("closes every tester's timer for the finished QA round", async () => {
    const other = task("Other task", "ready_for_qa", 1);
    const shared = task("Shared QA round", "ready_for_qa", 2);
    vi.setSystemTime(new Date("2026-11-24T15:00:00Z"));
    await startQa(qa, other.id);
    await startQa(qa, shared.id);
    vi.setSystemTime(new Date("2026-11-24T16:00:00Z"));
    await startTimer(admin, shared.id);
    const earlierRound = addLog({ userId: new Types.ObjectId(), workItemId: shared._id, projectId, kind: "qa", submissionNumber: 1 });
    const expired = addLog({ userId: new Types.ObjectId(), workItemId: shared._id, projectId, kind: "qa", submissionNumber: 2, startedAt: new Date("2026-11-24T05:00:00Z") });
    vi.setSystemTime(now);
    const [unrelated, testerLog, adminLog] = db.logs;

    await expect(finishTesting(qa, shared.id)).resolves.toEqual({ clean: true });
    expect(testerLog.endedAt).toEqual(now);
    expect(adminLog.endedAt).toEqual(now);
    expect(expired).toMatchObject({ endedAt: new Date("2026-11-24T15:00:00Z"), autoPaused: true });
    expect(unrelated.endedAt).toBeNull();
    expect(earlierRound.endedAt).toBeNull();
    expect(Submission.updateOne).toHaveBeenLastCalledWith(
      { workItemId: shared._id, number: 2 },
      { qa: expect.objectContaining({ qaHours: 13 }) },
    );
  });

  it("auto-pauses every expired timer at its own cutoff and returns the live timers", async () => {
    const live = task("Live", "in_progress");
    const firstExpired = task("Expired first", "in_progress");
    const secondExpired = task("Expired second", "in_progress");
    const liveLog = addLog({ userId: dev.id, workItemId: live._id, projectId, startedAt: new Date("2026-11-24T08:00:00Z") });
    const first = addLog({ userId: dev.id, workItemId: firstExpired._id, projectId, startedAt: new Date("2026-11-24T05:00:00Z") });
    const second = addLog({ userId: dev.id, workItemId: secondExpired._id, projectId, startedAt: new Date("2026-11-24T06:00:00Z") });

    await expect(getRunningLogs(dev.id)).resolves.toEqual([liveLog]);
    expect(first).toMatchObject({ endedAt: new Date("2026-11-24T15:00:00Z"), durationMin: 600, autoPaused: true });
    expect(second).toMatchObject({ endedAt: new Date("2026-11-24T16:00:00Z"), durationMin: 600, autoPaused: true });
    expect([live.status, firstExpired.status, secondExpired.status]).toEqual(["in_progress", "paused", "paused"]);
  });

  it("does not pause the task when a different user's timer has yet to hit its cutoff", async () => {
    const shared = task("Shared", "in_progress");
    const expired = addLog({ userId: dev.id, workItemId: shared._id, projectId, startedAt: new Date("2026-11-24T06:00:00Z") });
    const live = addLog({ userId: new Types.ObjectId(), workItemId: shared._id, projectId });

    await expect(getRunningLogs(dev.id)).resolves.toEqual([]);
    expect(expired.endedAt).toEqual(new Date("2026-11-24T16:00:00Z"));
    expect(live.endedAt).toBeNull();
    expect(shared.status).toBe("in_progress");
  });
});
