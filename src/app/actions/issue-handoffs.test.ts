// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { AsyncLocalStorage } from "node:async_hooks";
import { Types } from "mongoose";
import { actor } from "@/server/auth";
import { Issue, Notification, Project, Sprint, Submission, TimeLog, WorkItem } from "@/server/models";
import { myWork, qaHome } from "@/server/queries";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { createIssueAction, issueAction } from "./issues";
import { completeAction, finishTestingAction, startQaAction, startTimerAction } from "./work";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth", async (original) => ({ ...await original<typeof import("@/server/auth")>(), actor: vi.fn() }));
vi.mock("@/server/push", () => ({ sendPush: vi.fn() }));

const dev = { id: new Types.ObjectId().toString(), name: "Dev", username: "dev", roles: ["member"], isQa: false, isAdmin: false, capacityHoursPerDay: 8 };
const qa = { ...dev, id: new Types.ObjectId().toString(), name: "QA", username: "qa", roles: ["qa"], isQa: true };
let db: TestReplSet;
beforeAll(async () => { db = await startTestReplSet(); }, 180_000);
afterAll(async () => { await db?.stop(); });

async function newTask(code: string, testers = [qa.id]) {
  const startDate = "2020-01-06";
  const project = await Project.create({ code, name: code, startDate, deadline: "2030-01-01", status: "active", memberIds: [dev.id, ...testers] });
  const sprint = await Sprint.create({ projectId: project.id, name: "Sprint", startDate, workingDates: [startDate], durationDays: 1, developmentDays: 1, qaDays: 0, deploymentDays: 0 });
  return WorkItem.create({ projectId: project.id, sprintId: sprint.id, title: "Signup", assigneeId: dev.id, status: "in_progress", branch: "feature/signup" });
}

it("routes fixes and reopens through both work queues and preserves each testing round", async () => {
  const task = await newTask("QA");
  const scope = { workItemId: task._id };
  vi.mocked(actor).mockResolvedValue(dev);
  expect(await completeAction(task.id, { commits: [], qaReady: true })).toMatchObject({ ok: true });

  vi.mocked(actor).mockResolvedValue(qa);
  expect(await startQaAction(task.id)).toMatchObject({ ok: true });
  for (const title of ["Invalid input", "Missing toast"]) {
    expect(await createIssueAction(task.id, { title })).toMatchObject({ ok: true });
  }
  expect(await finishTestingAction(task.id)).toMatchObject({ ok: true, data: { clean: false } });
  const [input, toast] = await Issue.find(scope).sort({ number: 1 });

  vi.mocked(actor).mockResolvedValue(dev);
  expect(await issueAction(input.id, "fix", " ")).toMatchObject({ ok: false });
  expect(await issueAction(input.id, "fix", "Validate email")).toEqual({ ok: true, data: { passed: false } });
  expect((await qaHome(qa)).retests).toMatchObject([{ id: input.id, itemId: task.id }]);
  vi.mocked(actor).mockResolvedValue(qa);
  expect(await issueAction(input.id, "verify")).toEqual({ ok: true, data: { passed: false } });
  expect(await issueAction(input.id, "reopen", "Whitespace still accepted")).toEqual({ ok: true, data: { passed: false } });
  expect(await Issue.findById(toast.id)).toMatchObject({ status: "open" });
  vi.mocked(actor).mockResolvedValue(dev);
  expect(await issueAction(input.id, "fix", "Trim and validate email")).toEqual({ ok: true, data: { passed: false } });
  // Two saves racing on the last fix must create just one retest submission.
  const saves = await Promise.all([issueAction(toast.id, "fix", "Show toast"), issueAction(toast.id, "fix", "Show toast")]);
  expect(saves.filter((result) => result.ok)).toEqual([{ ok: true, data: { passed: false } }]);
  expect(await Submission.countDocuments(scope)).toBe(2);
  expect(await Submission.findOne({ ...scope, number: 2 }).lean()).toMatchObject({
    fixDescription: "#1 Invalid input — Trim and validate email\n#2 Missing toast — Show toast", devHoursSinceLast: 0, qa: { result: "pending" },
  });
  expect(await TimeLog.countDocuments({ ...scope, kind: "rework" })).toBe(0);
  expect(await Notification.countDocuments({ userId: qa.id, type: "issue_fixed", text: /Ready for QA/ })).toBe(3);
  expect((await qaHome(qa)).queue).toMatchObject([{ id: task.id, canTest: true }]);

  vi.mocked(actor).mockResolvedValue(qa);
  expect(await startQaAction(task.id)).toMatchObject({ ok: true });
  expect(await issueAction(input.id, "reopen", "Still fails")).toEqual({ ok: true, data: { passed: false } });
  expect(await Submission.findOne({ ...scope, number: 2 }).lean()).toMatchObject({ qa: { result: "fail", reason: "Reopened #1 Invalid input: Still fails" } });
  expect(await TimeLog.countDocuments({ ...scope, endedAt: null })).toBe(0);
  expect(await Notification.countDocuments({ userId: dev.id, type: "issue_reopened", text: /Still fails/ })).toBe(1);
  expect((await myWork(dev)).items).toMatchObject([{ id: task.id, status: "qa_failed", issues: { unresolved: 1, awaitingRetest: 1 } }]);

  vi.mocked(actor).mockResolvedValue(dev);
  expect(await startTimerAction(task.id)).toMatchObject({ ok: true });
  expect(await issueAction(input.id, "fix", "Handle blanks")).toEqual({ ok: true, data: { passed: false } });
  expect(await TimeLog.countDocuments({ ...scope, kind: "rework", endedAt: { $ne: null } })).toBe(1);
  expect(await WorkItem.findById(task.id).lean()).toMatchObject({ submissionCount: 3, qaCycles: 2 });

  vi.mocked(actor).mockResolvedValue(qa);
  expect(await startQaAction(task.id)).toMatchObject({ ok: true });
  expect(await issueAction(input.id, "verify")).toEqual({ ok: true, data: { passed: false } });
  expect(await issueAction(toast.id, "verify")).toEqual({ ok: true, data: { passed: true } });
  expect(await WorkItem.findById(task.id).lean()).toMatchObject({ status: "ready_for_prod" });
  const rounds = await Submission.find(scope).sort({ number: 1 }).lean();
  expect(rounds.map((round) => round.qa.result)).toEqual(["fail", "fail", "pass"]);
}, 30_000);

it("lets two testers report, verify and reopen individual issues while development continues", async () => {
  const otherQa = { ...qa, id: new Types.ObjectId().toString() };
  const task = await newTask("PARALLEL", [qa.id, otherQa.id]);
  const scope = { workItemId: task._id };
  const request = new AsyncLocalStorage<typeof dev>();
  vi.mocked(actor).mockImplementation(async () => request.getStore()!);

  const reports = await Promise.all([
    request.run(qa, () => createIssueAction(task.id, { title: "Wrong total" })),
    request.run(otherQa, () => createIssueAction(task.id, { title: "Missing invoice" })),
  ]);
  expect(reports.every(result => result.ok)).toBe(true);
  const first = await Issue.findOne({ ...scope, title: "Wrong total" }).orFail();
  const second = await Issue.findOne({ ...scope, title: "Missing invoice" }).orFail();
  expect(first.number).not.toBe(second.number);
  await request.run(dev, async () => {
    expect(await issueAction(first.id, "fix", "Include tax")).toEqual({ ok: true, data: { passed: false } });
    expect(await issueAction(first.id, "verify")).toMatchObject({ ok: false });
  });
  expect((await qaHome(otherQa)).retests).toEqual(expect.arrayContaining([expect.objectContaining({ id: first.id, itemId: task.id })]));
  expect(await Issue.findById(second.id)).toMatchObject({ status: "open" });

  const results = await Promise.all([
    request.run(otherQa, () => issueAction(first.id, "verify")),
    request.run(dev, () => issueAction(second.id, "fix", "Attach invoice")),
    request.run(qa, () => createIssueAction(task.id, { title: "Missing receipt" })),
  ]);
  expect(results.every(result => result.ok)).toBe(true);
  expect(await Issue.findById(first.id)).toMatchObject({ status: "verified" });
  expect(await Issue.findById(second.id)).toMatchObject({ status: "fixed" });
  expect(await Issue.findOne({ ...scope, title: "Missing receipt" })).toMatchObject({ status: "open" });

  expect(await request.run(qa, () => issueAction(second.id, "reopen", "PDF still empty"))).toEqual({ ok: true, data: { passed: false } });
  expect(await Notification.exists({ userId: dev.id, type: "issue_reopened", href: `/items/${task.id}?tab=issues#issue-${second.id}` })).toBeTruthy();
  expect(await request.run(dev, () => issueAction(second.id, "fix", "Write PDF content"))).toEqual({ ok: true, data: { passed: false } });
  expect(await Notification.exists({ userId: qa.id, type: "issue_fixed", href: `/items/${task.id}?tab=issues#issue-${second.id}` })).toBeTruthy();
  expect(await Submission.countDocuments(scope)).toBe(0);
  expect(await WorkItem.findById(task.id)).toMatchObject({ status: "in_progress" });
}, 30_000);
