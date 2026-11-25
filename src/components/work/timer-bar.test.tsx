import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act, render, screen } from "@testing-library/react";
const m = vi.hoisted(() => ({ running: null as { itemId: string; title: string; projectCode: string; kind: string; startedAt: string; accumulatedMs: number } | null }));
vi.mock("./work-provider", () => ({ useWork: () => ({ running: m.running, pending: false, isBusy: () => false }) }));
vi.mock("./item-actions", () => ({ PauseButton: () => <button>Pause</button> }));
import { TimerBar } from "./timer-bar";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-24T10:00:00Z")); m.running = { itemId: "task", title: "Validation", projectCode: "APP", kind: "dev", startedAt: "2026-11-24T10:00:00Z", accumulatedMs: 1805000 }; });
afterEach(() => vi.useRealTimers());
it("resumes at the saved work time and adds only active elapsed time", () => {
  render(<TimerBar />);
  expect(screen.getByText("30:05")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(5000); });
  expect(screen.getByText("30:10")).toBeInTheDocument();
});
it("continues after another break without counting the break itself", () => {
  const view = render(<TimerBar />);
  act(() => { vi.advanceTimersByTime(5000); });
  m.running = null; view.rerender(<TimerBar />);
  expect(screen.queryByLabelText("Running timer")).not.toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(20 * 60000); });
  m.running = { itemId: "task", title: "Validation", projectCode: "APP", kind: "dev", startedAt: new Date().toISOString(), accumulatedMs: 1810000 };
  view.rerender(<TimerBar />);
  expect(screen.getByText("30:10")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.getByText("30:11")).toBeInTheDocument();
});

it("hydrates a running timer without differing server and client clock text", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.innerHTML = renderToString(<TimerBar />);
  vi.setSystemTime(new Date("2026-11-24T10:00:05Z"));
  const errors: unknown[] = [];
  let root!: ReturnType<typeof hydrateRoot>;
  try {
    await act(async () => { root = hydrateRoot(container, <TimerBar />, { onRecoverableError: error => errors.push(error) }); });
    expect(errors).toEqual([]);
    expect(container).toHaveTextContent("30:10");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
