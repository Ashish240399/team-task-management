import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RunningTimer } from "@/server/queries";
import { TimerBar } from "./timer-bar";
import { WorkProvider } from "./work-provider";

const actions = vi.hoisted(() => ({ pause: vi.fn(), detail: vi.fn(), complete: vi.fn(), push: vi.fn(), confirm: vi.fn(), poll: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: actions.push, refresh: actions.refresh }) }));
vi.mock("@/app/actions/work", () => ({ pauseTimerAction: actions.pause, getItemDetailAction: actions.detail, completeAction: actions.complete, confirmTimerAction: actions.confirm, getRunningTimerAction: actions.poll }));

const validation: NonNullable<RunningTimer> = {
  itemId: "task-a", title: "Validation", projectId: "app", projectCode: "APP",
  kind: "dev", startedAt: "2026-11-24T10:00:00Z", accumulatedMs: 1805000,
};
const exportReport: NonNullable<RunningTimer> = {
  itemId: "task-b", title: "Export report", projectId: "app", projectCode: "APP",
  kind: "rework", startedAt: "2026-11-24T09:59:55Z", accumulatedMs: 0,
};

function timerBar(running: NonNullable<RunningTimer>[]) {
  return <WorkProvider userId="member" running={running}><TimerBar /></WorkProvider>;
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shows elapsed time independently for each active timer", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
  render(timerBar([validation, exportReport]));
  const first = within(screen.getByRole("region", { name: "Validation" }));
  const second = within(screen.getByRole("region", { name: "Export report" }));
  expect(first.getByText("30:05")).toBeInTheDocument();
  expect(second.getByText("0:05")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(5000); });
  expect(first.getByText("30:10")).toBeInTheDocument();
  expect(second.getByText("0:10")).toBeInTheDocument();
});

it("opens a popup and confirms only the task asking whether the developer is still working", async () => {
  actions.confirm.mockResolvedValue({ ok: true });
  render(timerBar([{ ...validation, confirmationDeadline: "2026-11-24T23:00:00Z" }, exportReport]));
  const user = userEvent.setup();
  const popup = within(screen.getByRole("dialog", { name: "Are you still working on Validation?" }));
  await user.click(popup.getByRole("button", { name: "Yes, keep working" }));
  expect(actions.confirm).toHaveBeenCalledExactlyOnceWith("task-a");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Export report" })).toBeInTheDocument();
});

it("shows a background reminder and removes an expired timer without reloading the page", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T22:00:00Z"));
  actions.poll.mockResolvedValueOnce({ ok: true, data: [{ ...validation, confirmationDeadline: "2026-11-24T23:00:00Z" }] }).mockResolvedValueOnce({ ok: true, data: [] });
  render(timerBar([validation]));
  await act(async () => { await vi.advanceTimersByTimeAsync(45_000); });
  expect(screen.getByRole("dialog", { name: "Are you still working on Validation?" })).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(45_000); });
  expect(screen.queryByLabelText("Running timers")).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("lets the developer say No and then asks about the next pending task", async () => {
  actions.confirm.mockResolvedValue({ ok: true });
  render(timerBar([{ ...validation, confirmationDeadline: "2026-11-24T23:00:00Z" }, { ...exportReport, confirmationDeadline: "2026-11-24T23:00:00Z" }]));
  const user = userEvent.setup();
  await user.click(within(screen.getByRole("dialog", { name: "Are you still working on Validation?" })).getByRole("button", { name: "No, pause at 10 PM" }));
  expect(actions.confirm).toHaveBeenCalledExactlyOnceWith("task-a", false);
  expect(screen.getByRole("dialog", { name: "Are you still working on Export report?" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Are you still working on Export report?" })).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Yes, keep working" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Validation" })).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Export report" })).toBeInTheDocument();
});

it("does not dismiss the check-in with Escape or treat a failed response as confirmation", async () => {
  actions.confirm.mockResolvedValue({ ok: false, error: "Connection lost" });
  render(timerBar([{ ...validation, confirmationDeadline: "2026-11-24T23:00:00Z" }]));
  const user = userEvent.setup();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Yes, keep working" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it("focuses the check-in question so typing Enter cannot accidentally pause a timer", async () => {
  actions.confirm.mockResolvedValue({ ok: true });
  render(timerBar([{ ...validation, confirmationDeadline: "2026-11-24T23:00:00Z" }]));
  expect(screen.getByRole("heading", { name: "Are you still working on Validation?" })).toHaveFocus();
  await userEvent.setup().keyboard("{Enter}");
  expect(actions.confirm).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it("pauses the selected timer and leaves the other timer visible", async () => {
  actions.pause.mockResolvedValue({ ok: true, data: undefined });
  render(timerBar([validation, exportReport]));
  const user = userEvent.setup();
  await user.click(within(screen.getByRole("region", { name: "Validation" })).getByRole("button", { name: "Pause" }));
  await user.click(screen.getByRole("menuitem", { name: "Just pause" }));
  expect(actions.pause).toHaveBeenCalledExactlyOnceWith(undefined, "task-a");
  expect(screen.queryByRole("region", { name: "Validation" })).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Export report" })).toBeInTheDocument();
});

it("completes the selected task and leaves the other timer visible", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  actions.detail.mockResolvedValue({
    ok: true,
    data: {
      item: { id: "task-a", title: "Validation", branch: "feature/validation", submissionCount: 0, qaCycles: 0, qaRequired: false, loggedMin: 30 },
      issues: [],
      submissions: [],
    },
  });
  actions.complete.mockResolvedValue({ ok: true, data: { noQaTester: false } });
  render(timerBar([validation, exportReport]));
  const user = userEvent.setup();
  await user.click(within(screen.getByRole("region", { name: "Validation" })).getByRole("button", { name: "Complete" }));
  expect(actions.detail).toHaveBeenCalledExactlyOnceWith("task-a");
  const dialog = within(screen.getByRole("dialog", { name: "Mark complete · Submission #1" }));
  expect(dialog.getByText("Validation")).toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: "Submit #1" }));
  expect(actions.complete).toHaveBeenCalledExactlyOnceWith("task-a", expect.objectContaining({ commits: [], qaReady: false }));
  expect(screen.queryByRole("region", { name: "Validation" })).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Export report" })).toBeInTheDocument();
});

it("continues after another break without counting the break itself", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
  const view = render(timerBar([validation]));
  act(() => { vi.advanceTimersByTime(5000); });
  view.rerender(timerBar([]));
  expect(screen.queryByLabelText("Running timers")).not.toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(20 * 60000); });
  view.rerender(timerBar([{ ...validation, startedAt: new Date().toISOString(), accumulatedMs: 1810000 }]));
  expect(screen.getByText("30:10")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.getByText("30:11")).toBeInTheDocument();
});

it("hydrates running timers without differing server and client clock text", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
  const container = document.createElement("div");
  document.body.appendChild(container);
  const timers = timerBar([validation, exportReport]);
  container.innerHTML = renderToString(timers);
  vi.setSystemTime(new Date("2026-11-24T10:00:05Z"));
  const errors: unknown[] = [];
  let root!: ReturnType<typeof hydrateRoot>;
  try {
    await act(async () => { root = hydrateRoot(container, timers, { onRecoverableError: error => errors.push(error) }); });
    expect(errors).toEqual([]);
    expect(within(within(container).getByRole("region", { name: "Validation" })).getByRole("timer")).toHaveTextContent(/^30:10$/);
    expect(within(within(container).getByRole("region", { name: "Export report" })).getByRole("timer")).toHaveTextContent(/^0:10$/);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
