// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ cookie: vi.fn(), aggregate: vi.fn(), detail: vi.fn(), timers: vi.fn(), unread: vi.fn() }));
vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: m.cookie }), headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/queries", () => ({ itemDetail: m.detail, runningTimers: m.timers, unreadCount: m.unread }));
vi.mock("@/server/planning-transaction", () => ({ withItemPlanning: async (_id: string, fn: () => Promise<unknown>) => fn(), withProjectPlanning: async (_id: string, fn: () => Promise<unknown>) => fn(), withTimeLogPlanning: async (_id: string, fn: () => Promise<unknown>) => fn(), withTimeCorrectionPlanning: async (_id: string, fn: () => Promise<unknown>) => fn(), withDependencyPlanning: async (_id: string, fn: () => Promise<unknown>) => fn(), withIssuePlanning: async (_id: string, fn: () => Promise<unknown>) => fn(), withMutationTransaction: async (fn: () => Promise<unknown>) => fn(), deferPlanningEffect: () => false }));
import { Session, User, WorkItem, Comment, Notification } from "@/server/models";
import { sessionExpiry } from "@/lib/domain/session";
import { createSessionToken } from "@/lib/domain/session-token";
import { addCommentAction, editCommentAction, deleteCommentAction, proposeTaskAction, updateItemDatesAction } from "./items";
import { issueCommentAction } from "./issues";
import { createUserAction, revealPasswordAction } from "./users";
import { updateSettingsAction, savePushSubscriptionAction } from "./admin";
import { addManualEntryAction, requestCorrectionAction } from "./time";
import { markReadAction, unreadCountAction } from "./notifications";
import { startTimerAction, setBranchAction, pauseTimerAction, completeAction, startQaAction, finishTestingAction, dependencyAction, getItemDetailAction, getRunningTimerAction } from "./work";

const id = "64b000000000000000000001";
const secret = "product-manager-action-test-secret".repeat(3);
beforeEach(async () => {
  vi.stubEnv("CREDENTIAL_ENC_KEY", secret);
  vi.spyOn(Session, "aggregate").mockImplementation(m.aggregate);
  m.aggregate.mockResolvedValue([{ user: { _id: new Types.ObjectId(id), name: "Product Manager", username: "pm", roles: ["product_manager"], isActive: true } }]);
  m.cookie.mockReturnValue({ value: await createSessionToken("p".repeat(43), sessionExpiry(false, new Date()), secret) });
  m.detail.mockResolvedValue({ item: { id, title: "Search" } }); m.timers.mockResolvedValue([]); m.unread.mockResolvedValue(0);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it.each([
  ["comment", () => addCommentAction(id, "hello")],
  ["edit comment", () => editCommentAction(id, "hello")],
  ["delete comment", () => deleteCommentAction(id)],
  ["task proposal", () => proposeTaskAction(id, {} as never)],
  ["reschedule", () => updateItemDatesAction(id, {} as never)],
  ["issue comment", () => issueCommentAction(id, "hello")],
  ["create user", () => createUserAction({} as never)],
  ["password reveal", () => revealPasswordAction(id)],
  ["settings", () => updateSettingsAction({} as never)],
  ["push subscription", () => savePushSubscriptionAction({} as never)],
  ["manual time", () => addManualEntryAction({ itemId: id, date: "2026-11-30", start: "09:00", end: "10:00", reason: "Meeting" })],
  ["time correction", () => requestCorrectionAction(id, {} as never)],
  ["notification write", () => markReadAction()],
  ["start timer", () => startTimerAction(id)],
  ["branch", () => setBranchAction(id, "feature/search")],
  ["pause timer", () => pauseTimerAction()],
  ["complete", () => completeAction(id, { commits: [], qaReady: true })],
  ["start QA", () => startQaAction(id)],
  ["finish QA", () => finishTestingAction(id)],
  ["dependency", () => dependencyAction(id, "acknowledge")],
] as const)("denies direct Product Manager %s requests before persistence", async (_name, action) => {
  const writes = [vi.spyOn(User, "create"), vi.spyOn(WorkItem, "create"), vi.spyOn(Comment, "create"), vi.spyOn(Notification, "updateMany")];
  expect(await action()).toMatchObject({ ok: false, error: expect.stringMatching(/read.only/i) });
  for (const write of writes) expect(write).not.toHaveBeenCalled();
});
it("allows detail, timer-state and unread-count reads for a Product Manager", async () => {
  expect(await getItemDetailAction(id)).toEqual({ ok: true, data: { item: { id, title: "Search" } } });
  expect(await getRunningTimerAction()).toEqual({ ok: true, data: [] });
  expect(await unreadCountAction()).toEqual({ ok: true, data: 0 });
});
